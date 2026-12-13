import type { Database } from '../db'
import type { CustomsBuyerRow, CustomsQueryInput } from '../shared/types'
import { domainOf, localDateKey, normalizeDomain, nowIso } from '../shared/util'
import { checkMx, isUsableEmail } from './emailFinder'
import { addContact } from './contacts'
import { importCustomsBuyers } from './customsImport'
import { generateDrafts } from './generation'
import { runSendJob } from './sender'
import { todayCounter } from '../repos/messages'
import { insideSendWindow } from '../shared/util'
import type { Mailer } from './mailer'
import type { SettingsService } from './settings'
import type { TradeAiService } from './tradeai'

const PROC_TITLE_RE =
  /procurement|purchas|buyer|sourcing|supply\s*chain|compras|comprador|abastecimiento|suministros|adquisiciones|achats|approvisionnement|suprimentos|采购|买手|供应链|采购经理|采购总监/i

function isProcurementSignal(email: string, title: string): boolean {
  const local = String(email || '').split('@')[0] || ''
  return PROC_TITLE_RE.test(title) || PROC_TITLE_RE.test(local)
}

export interface CustomsAutomationOptions {
  hsCode: string
  countryCode?: string
  months: number
  maxBuyers: number
  autoSend: boolean
  maxSends: number
}

export interface CustomsAutomationResult {
  buyers: number
  companies: number
  withDomain: number
  contactsAdded: number
  draftsCreated: number
  approved: number
  sent: number
  failed: number
  skipped: number
  detail: string
}

export interface CustomsAutomationContext {
  db: Database
  settings: SettingsService
  tradeAi: TradeAiService
  now?: () => Date
  mailerFactory?: () => Mailer
  onProgress?: (message: string) => void
}

interface CompanyRow {
  id: number
  name: string
  domain: string
  status: string
  notes: string
}

function dateRange(now: Date, months: number): { from: string; to: string } {
  const to = new Date(now)
  const from = new Date(now)
  from.setMonth(from.getMonth() - Math.min(24, Math.max(1, months)))
  return { from: localDateKey(from), to: localDateKey(to) }
}

function pickContacts(
  emails: { name: string; position: string; email: string }[],
  domain: string,
  limit = 5,
): { name: string; title: string; email: string }[] {
  const seen = new Set<string>()
  return emails
    .filter((item) => {
      const email = String(item.email || '').trim().toLowerCase()
      if (!email || !isUsableEmail(email) || domainOf(email) !== domain) return false
      if (seen.has(email)) return false
      seen.add(email)
      return true
    })
    .sort((a, b) => {
      const ap = isProcurementSignal(a.email, a.position) ? 0 : 1
      const bp = isProcurementSignal(b.email, b.position) ? 0 : 1
      if (ap !== bp) return ap - bp
      if (Boolean(a.name) !== Boolean(b.name)) return a.name ? -1 : 1
      return a.email.localeCompare(b.email)
    })
    .slice(0, limit)
    .map((item) => ({ name: item.name, title: item.position, email: item.email.trim().toLowerCase() }))
}

/**
 * 定时获客主流程：海关采购商 → 企业官网 → 邮箱挖掘 → 商机/联系人 → 开发信 →（可选）自动发送。
 * 五条红线仍然在 runSendJob / policy 里逐条执行；这里只做获客与草稿生成。
 */
export async function runCustomsAutomation(
  ctx: CustomsAutomationContext,
  options: CustomsAutomationOptions,
): Promise<CustomsAutomationResult> {
  const now = ctx.now ? ctx.now() : new Date()
  const range = dateRange(now, options.months)
  const query: CustomsQueryInput = {
    hsCode: options.hsCode,
    countryCode: options.countryCode || undefined,
    dateFrom: range.from,
    dateTo: range.to,
    limit: Math.min(20, Math.max(1, options.maxBuyers)),
  }
  const progress = ctx.onProgress || (() => undefined)
  progress(`查询易查云：HS ${query.hsCode}，${query.dateFrom} ~ ${query.dateTo}`)
  const found = await ctx.tradeAi.query(query)
  const buyers = found.rows.slice(0, query.limit)
  if (!buyers.length) {
    return {
      buyers: 0,
      companies: 0,
      withDomain: 0,
      contactsAdded: 0,
      draftsCreated: 0,
      approved: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      detail: `易查云没有返回采购商（HS ${query.hsCode}，${query.dateFrom} ~ ${query.dateTo}）`,
    }
  }

  const hasMessages = ctx.db.prepare(
    "SELECT 1 FROM messages WHERE company_id = ? AND status IN ('pending','approved','sending','sent') LIMIT 1",
  )
  const eligible: CustomsBuyerRow[] = []
  let skipped = 0
  for (const buyer of buyers) {
    const existing = ctx.db
      .prepare('SELECT id FROM companies WHERE lower(name) = lower(?) LIMIT 1')
      .get<{ id: number }>(buyer.name)
    if (existing && hasMessages.get(existing.id)) {
      skipped += 1
      continue
    }
    eligible.push(buyer)
  }
  if (!eligible.length) {
    return {
      buyers: buyers.length,
      companies: 0,
      withDomain: 0,
      contactsAdded: 0,
      draftsCreated: 0,
      approved: 0,
      sent: 0,
      failed: 0,
      skipped,
      detail: `本轮 ${buyers.length} 家采购商都已有邮件记录，跳过`,
    }
  }

  importCustomsBuyers(ctx.db, query, eligible)
  const companyRows: CompanyRow[] = []
  let withDomain = 0
  let contactsAdded = 0
  const findCompany = ctx.db.prepare(
    'SELECT id, name, domain, status, notes FROM companies WHERE lower(name) = lower(?) LIMIT 1',
  )
  const updateDomain = ctx.db.prepare(
    `UPDATE companies SET domain = ?, domain_confidence = 'high',
       status = CASE WHEN status IN ('needs_domain','no_domain') THEN 'ready' ELSE status END,
       notes = ?, updated_at = ? WHERE id = ?`,
  )
  const hasExactContacts = ctx.db.prepare(
    "SELECT 1 FROM contacts WHERE company_id = ? AND valid = 1 AND match_type = 'exact' AND priority <= 2 LIMIT 1",
  )
  const mxCache = new Map<string, { ok: boolean; host: string }>()

  for (let index = 0; index < eligible.length; index += 1) {
    const buyer = eligible[index]
    progress(`[${index + 1}/${eligible.length}] ${buyer.name}`)
    const company = findCompany.get<CompanyRow>(buyer.name)
    if (!company) {
      skipped += 1
      continue
    }
    let domain = normalizeDomain(company.domain)
    let info: { website: string; email: string; name: string; country: string } = {
      website: '',
      email: '',
      name: '',
      country: '',
    }
    if (!domain && buyer.merchantId) {
      try {
        info = await ctx.tradeAi.enterpriseInfo(buyer.merchantId)
      } catch (error) {
        progress(`  企业详情失败：${error instanceof Error ? error.message : String(error)}`)
      }
      domain = normalizeDomain(info.website)
    }
    if (!domain) {
      skipped += 1
      continue
    }
    const mx = await checkMx(domain, mxCache)
    if (!mx.ok) {
      progress(`  ${domain} 没有 MX 记录，跳过`)
      skipped += 1
      continue
    }
    withDomain += 1
    if (!company.domain) {
      const marker = `易查云自动获客 · 官网 ${domain}`
      const notes = company.notes.includes('易查云自动获客')
        ? company.notes
        : `${company.notes ? `${company.notes}；` : ''}${marker}`
      updateDomain.run(domain, notes, nowIso(), company.id)
    }

    if (!hasExactContacts.get(company.id)) {
      const candidates: { name: string; title: string; email: string }[] = []
      if (info.email && domainOf(info.email) === domain && isUsableEmail(info.email)) {
        candidates.push({ name: info.name, title: '', email: info.email.toLowerCase() })
      }
      try {
        const mined = await ctx.tradeAi.mineEmails(domain)
        candidates.push(...pickContacts(mined, domain))
      } catch (error) {
        progress(`  邮箱挖掘失败：${error instanceof Error ? error.message : String(error)}`)
      }
      const unique = new Map<string, { name: string; title: string; email: string }>()
      for (const candidate of candidates) unique.set(candidate.email, candidate)
      for (const candidate of unique.values()) {
        try {
          addContact(ctx.db, company.id, {
            email: candidate.email,
            name: candidate.name,
            title: candidate.title,
            priority: isProcurementSignal(candidate.email, candidate.title) ? 1 : 2,
            mxOk: true,
            mxHost: mx.host,
            source: 'tradeai',
          })
          contactsAdded += 1
        } catch {
          /* 已存在或格式不合法，跳过 */
        }
      }
    }
    companyRows.push({ ...company, domain })
    await new Promise((resolve) => setTimeout(resolve, 150))
  }

  const ids = companyRows.filter((row) => hasExactContacts.get(row.id)).map((row) => row.id)
  if (!ids.length) {
    return {
      buyers: buyers.length,
      companies: companyRows.length,
      withDomain,
      contactsAdded,
      draftsCreated: 0,
      approved: 0,
      sent: 0,
      failed: 0,
      skipped,
      detail: `抓到 ${withDomain} 家有官网，但还没有可联系邮箱/联系人`,
    }
  }

  const hasProcurement = ctx.db.prepare(
    "SELECT 1 FROM contacts WHERE company_id = ? AND valid = 1 AND match_type = 'exact' AND priority = 1 LIMIT 1",
  )
  const autoIds = options.autoSend ? ids.filter((id) => hasProcurement.get(id)) : ids
  if (options.autoSend && !autoIds.length) {
    return {
      buyers: buyers.length,
      companies: companyRows.length,
      withDomain,
      contactsAdded,
      draftsCreated: 0,
      approved: 0,
      sent: 0,
      failed: 0,
      skipped,
      detail: `抓到 ${withDomain} 家有官网，但没有识别出采购角色，已保留联系人待人工处理`,
    }
  }
  const smtp = ctx.settings.smtpCredentials()
  const send = ctx.settings.send()
  const counter = todayCounter(ctx.db, localDateKey(now))
  const remaining = Math.max(0, Math.min(options.maxSends, send.dailyLimit - counter.sent))
  const smtpReady = Boolean(smtp.host && smtp.user && smtp.password)
  const inWindow = insideSendWindow(send, now)
  const canSend = options.autoSend && smtpReady && inWindow && remaining > 0
  const generated = generateDrafts(ctx.db, ctx.settings, ctx.settings.tier(), Math.max(10, autoIds.length * 2), {
    companyIds: autoIds,
    approveAllClean: canSend,
  })
  let sent = 0
  let failed = 0
  let sendNote = ''
  if (options.autoSend) {
    if (!smtpReady) {
      sendNote = '；SMTP 未配置，本次只生成草稿，配置后再发送'
    } else if (!inWindow) {
      sendNote = '；不在发送时段，本次只生成草稿'
    } else if (remaining <= 0) {
      sendNote = '；今日额度已满，本次只生成草稿'
    } else {
      const approved = ctx.db
        .prepare(
          `SELECT id FROM messages WHERE company_id IN (${autoIds.map(() => '?').join(',')})
           AND status = 'approved' ORDER BY id ASC LIMIT ?`,
        )
        .all<{ id: number }>(...autoIds, remaining)
      if (approved.length) {
        const summary = await runSendJob({
          db: ctx.db,
          settings: ctx.settings,
          ids: approved.map((row) => row.id),
          jobId: `customs-${Date.now().toString(36)}`,
          mailerFactory: ctx.mailerFactory,
        })
        sent = summary.sent
        failed = summary.failed
        sendNote = `；发送 ${summary.sent}，失败 ${summary.failed}`
      } else {
        sendNote = '；没有可发送的已通过草稿'
      }
    }
  }

  return {
    buyers: buyers.length,
    companies: companyRows.length,
    withDomain,
    contactsAdded,
    draftsCreated: generated.created,
    approved: generated.autoApproved,
    sent,
    failed,
    skipped,
    detail:
      `海关 ${buyers.length} 家，入选 ${companyRows.length} 家，官网 ${withDomain} 家，` +
      `新增联系人 ${contactsAdded}，生成草稿 ${generated.created}，自动通过 ${generated.autoApproved}` +
      sendNote,
  }
}
