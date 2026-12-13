import type { Database } from '../db'
import { getCompany, getContact } from '../repos/companies'
import { getTemplateBySegment } from '../repos/templates'
import { getMessages, updateMessageContent } from '../repos/messages'
import { buildVars, hasTodo, renderTemplate, unresolvedVars } from './render'
import type { SettingsService } from './settings'

export interface RerenderResult {
  updated: number
  skipped: { id: number; company: string; reason: string }[]
}

/**
 * 用「当前模板 + 当前发件人」重新渲染草稿。
 * 迁移进来的老草稿常带 TODO_ 占位符（当时 sender.json 没填），
 * 这个动作让它们可以批量修复，而不是逐封手改。
 */
export function rerenderMessages(db: Database, settings: SettingsService, ids: number[]): RerenderResult {
  const result: RerenderResult = { updated: 0, skipped: [] }
  const sender = settings.sender()
  const messages = getMessages(db, ids)
  for (const message of messages) {
    if (!['pending', 'approved', 'failed'].includes(message.status)) {
      result.skipped.push({ id: message.id, company: message.companyName, reason: `状态 ${message.status} 不需要重渲染` })
      continue
    }
    const company = message.companyId ? getCompany(db, message.companyId) : undefined
    const contact = message.contactId ? getContact(db, message.contactId) : undefined
    if (!company || !contact) {
      result.skipped.push({ id: message.id, company: message.companyName, reason: '缺少公司或联系人，无法重渲染' })
      continue
    }
    const template = getTemplateBySegment(db, message.segment)
    if (!template || !template.enabled) {
      result.skipped.push({ id: message.id, company: message.companyName, reason: `模板 ${message.segment} 未启用` })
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
      message.segment,
    )
    const subject = renderTemplate(template.subject, vars)
    const body = renderTemplate(template.body, vars)
    if (hasTodo(subject) || hasTodo(body) || unresolvedVars(subject).length || unresolvedVars(body).length) {
      result.skipped.push({ id: message.id, company: message.companyName, reason: '渲染后仍有占位符，先补发件人信息' })
      continue
    }
    updateMessageContent(db, message.id, subject, body)
    result.updated += 1
  }
  return result
}
