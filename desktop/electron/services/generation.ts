import type { Database } from '../db'
import type { AutomationTier, GenerateResult } from '../shared/types'
import { hasTodo, renderTemplate, segmentOf, buildVars, unresolvedVars } from './render'
import { getTemplateBySegment } from '../repos/templates'
import { insertMessage, sentCompanyExists, sentEmailExists } from '../repos/messages'
import { isOptout } from '../repos/inbox'
import type { SettingsService } from './settings'

interface Candidate {
  id: number
  code: string
  name: string
  country: string
  nature: string
  domain: string
  productDesc: string
}

interface ContactCandidate {
  id: number
  name: string
  title: string
  email: string
  priority: number
}

/**
 * 生成待审队列。平衡档：priority 1 且渲染干净的自动通过，其余进人工待审。
 * 一封一公司：同公司已有 pending/approved/sent 的直接跳过。
 */
export interface GenerateOptions {
  companyIds?: number[]
  approveAllClean?: boolean
}

export function generateDrafts(
  db: Database,
  settings: SettingsService,
  tier: AutomationTier = settings.tier(),
  limit = 300,
  options: GenerateOptions = {},
): GenerateResult {
  const result: GenerateResult = { created: 0, autoApproved: 0, pending: 0, messageIds: [], skipped: [] }

  const companies = db
    .prepare(
      `SELECT c.id AS id, c.code AS code, c.name AS name, c.country AS country, c.nature AS nature,
              c.domain AS domain, c.product_desc AS productDesc
       FROM companies c
       WHERE c.status IN ('ready', 'done') AND c.domain <> ''
         AND NOT EXISTS (
           SELECT 1 FROM messages m WHERE m.company_id = c.id
             AND m.status IN ('pending', 'approved', 'sending', 'sent')
         )
       ORDER BY c.id ASC`,
    )
    .all<Candidate>()

  const pickContact = db.prepare(
    `SELECT id, name, title, email, priority FROM contacts
     WHERE company_id = ? AND valid = 1 AND match_type = 'exact' AND priority <= 2
     ORDER BY priority ASC, (name = '') ASC, (title = '') ASC, email ASC
     LIMIT 1`,
  )

  const sender = settings.sender()
  const companyFilter =
    options.companyIds && options.companyIds.length
      ? new Set(options.companyIds.map((id) => Number(id)))
      : null

  db.exec('BEGIN IMMEDIATE')
  try {
    for (const company of companies) {
      if (result.created >= limit) break
      if (companyFilter && !companyFilter.has(company.id)) continue

      if (sentCompanyExists(db, company.id)) {
        result.skipped.push({ email: '', company: company.name, reason: '该公司已发送过' })
        continue
      }

      const contact = pickContact.get<ContactCandidate>(company.id)
      if (!contact) {
        result.skipped.push({ email: '', company: company.name, reason: '没有 priority 1/2 的本域名联系人' })
        continue
      }
      if (isOptout(db, contact.email) || sentEmailExists(db, contact.email)) {
        result.skipped.push({ email: contact.email, company: company.name, reason: '已退订或已发送过' })
        continue
      }

      const segment = segmentOf(company.nature, company.domain)
      const template = getTemplateBySegment(db, segment)
      if (!template || !template.enabled) {
        result.skipped.push({ email: contact.email, company: company.name, reason: `模板 ${segment} 缺失或未启用` })
        continue
      }

      const vars = buildVars(
        {
          name: company.name,
          country: company.country,
          nature: company.nature,
          domain: company.domain,
          productDesc: company.productDesc,
        },
        { name: contact.name, title: contact.title },
        sender,
        segment,
      )
      const subject = renderTemplate(template.subject, vars)
      const body = renderTemplate(template.body, vars)
      const clean =
        !hasTodo(subject) &&
        !hasTodo(body) &&
        unresolvedVars(subject).length === 0 &&
        unresolvedVars(body).length === 0 &&
        Boolean(company.name.trim()) &&
        Boolean(vars.first.trim())

      const autoApprove =
        clean &&
        (options.approveAllClean || tier === 'aggressive' || (tier === 'balanced' && contact.priority === 1))

      const messageId = insertMessage(db, {
        companyId: company.id,
        contactId: contact.id,
        templateId: template.id,
        segment,
        toEmail: contact.email,
        toName: contact.name,
        toTitle: contact.title,
        companyName: company.name,
        country: company.country,
        subject,
        body,
        status: autoApprove ? 'approved' : 'pending',
      })
      result.messageIds.push(messageId)
      result.created += 1
      if (autoApprove) result.autoApproved += 1
      else result.pending += 1
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }

  return result
}
