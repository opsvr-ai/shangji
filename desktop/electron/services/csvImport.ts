import fs from 'node:fs'
import path from 'node:path'
import type { Database } from '../db'
import type { ImportPolicy, MigrationReport } from '../shared/types'
import { readCsvFile, readJsonFile } from './csv'
import { localDateKey, normalizeDomain, normalizeEmail, nowIso } from '../shared/util'
import { COMPANY_STATUSES } from '../shared/constants'
import { collectFileState } from './leadsSource'
import { bumpCounter } from '../repos/messages'
import type { SettingsService } from './settings'

interface BuyerRow {
  id: string
  tier: string
  company: string
  country: string
  nature: string
  tickets: string
  amount_usd: string
  last_date: string
  product_desc: string
  domain: string
  domain_confidence: string
  status: string
  notes: string
}

interface ContactCsvRow {
  buyer_id: string
  company: string
  country: string
  query_domain: string
  name: string
  title: string
  email: string
  email_domain: string
  match: string
  priority: string
  has_proc_title: string
  linkedin: string
  source_file: string
  mx_ok: string
  mx_host: string
  kind: string
}

interface DraftRow {
  draft_id: string
  buyer_id: string
  company: string
  country: string
  segment: string
  to_name: string
  to_title: string
  to_email: string
  subject: string
  body: string
  status: string
  created: string
}

function toInt(value: string): number | null {
  const num = Number(String(value || '').replace(/,/g, ''))
  return Number.isFinite(num) && String(value).trim() !== '' ? Math.round(num) : null
}

function toFloat(value: string): number | null {
  const num = Number(String(value || '').replace(/,/g, ''))
  return Number.isFinite(num) && String(value).trim() !== '' ? num : null
}

/**
 * 一次性迁移 leads/*.csv → SQLite。幂等：companies 按 code upsert，
 * contacts 按 email 去重，messages 按 draft_code / to_email 去重。
 */
export interface ImportOptions {
  policy?: ImportPolicy
  mode?: 'initial' | 'incremental' | 'force'
}

export function importLeadsCsv(
  db: Database,
  settings: SettingsService,
  sourceDir: string,
  force = false,
  options: ImportOptions = {},
): MigrationReport {
  const policy: ImportPolicy = options.policy || 'overwrite'
  const mode = options.mode || (force ? 'force' : 'initial')
  const report: MigrationReport = {
    ok: true,
    sourceDir,
    alreadyDone: false,
    companies: { inserted: 0, updated: 0, skipped: 0 },
    contacts: { inserted: 0, skipped: 0, existing: 0 },
    messages: { inserted: 0, skipped: 0, existing: 0 },
    sends: { imported: 0 },
    optouts: { imported: 0 },
    warnings: [],
    finishedAt: nowIso(),
  }

  if (!fs.existsSync(sourceDir)) {
    return { ...report, ok: false, warnings: [`目录不存在：${sourceDir}`] }
  }
  if (settings.getBool('migration.done', false) && !force) {
    return { ...report, alreadyDone: true, warnings: ['已经迁移过。如需重新导入请点「重新迁移」'] }
  }

  const buyers = readCsvFile(path.join(sourceDir, 'buyers.csv'))
  if (!buyers || !buyers.rows.length) {
    return { ...report, ok: false, warnings: ['缺少 buyers.csv 或文件为空'] }
  }

  const now = nowIso()
  const insertCompany = db.prepare(
    `INSERT INTO companies (code, name, country, nature, tier, tickets, amount_usd, last_date, product_desc,
       domain, domain_confidence, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const updateCompany = db.prepare(
    `UPDATE companies SET name = ?, country = ?, nature = ?, tier = ?, tickets = ?, amount_usd = ?, last_date = ?,
       product_desc = ?, domain = ?, domain_confidence = ?, status = ?, notes = ?, updated_at = ?
     WHERE code = ?`,
  )
  const findCompany = db.prepare(
    `SELECT id, name, country, nature, tier, tickets, amount_usd, last_date, product_desc, domain,
            domain_confidence, status, notes FROM companies WHERE code = ?`,
  )

  db.exec('BEGIN IMMEDIATE')
  try {
    for (const raw of buyers.rows as unknown as BuyerRow[]) {
      const code = String(raw.id || '').trim()
      const name = String(raw.company || '').trim()
      if (!code || !name) {
        report.companies.skipped += 1
        continue
      }
      let status = String(raw.status || '').trim() || 'needs_domain'
      if (!COMPANY_STATUSES.includes(status as never)) {
        report.warnings.push(`${code} 的状态「${status}」未知，按 needs_domain 处理`)
        status = 'needs_domain'
      }
      const values = [
        name,
        String(raw.country || '').trim(),
        String(raw.nature || '').trim(),
        String(raw.tier || '').trim(),
        toInt(raw.tickets),
        toFloat(raw.amount_usd),
        String(raw.last_date || '').trim() || null,
        String(raw.product_desc || '').trim(),
        normalizeDomain(raw.domain || ''),
        String(raw.domain_confidence || '').trim(),
        status,
        String(raw.notes || '').trim(),
      ]
      const existing = findCompany.get<ExistingCompanyRow>(code)
      if (existing) {
        if (policy === 'overwrite' && companyChanged(existing, values)) {
          updateCompany.run(...values, now, code)
          report.companies.updated += 1
        } else {
          report.companies.skipped += 1
        }
      } else {
        insertCompany.run(code, ...values, now, now)
        report.companies.inserted += 1
      }
    }

    // contacts：只导入 priority 1/2 且 match=exact，17k 条噪声不进库
    const contactFile = readCsvFile(path.join(sourceDir, 'emails_validated.csv')) ?? readCsvFile(path.join(sourceDir, 'emails.csv'))
    if (contactFile) {
      const insertContact = db.prepare(
        `INSERT OR IGNORE INTO contacts (company_id, name, title, email, email_domain, match_type, priority,
           has_proc_title, mx_ok, mx_host, kind, linkedin, source_file, valid, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      const findCompany2 = db.prepare('SELECT id FROM companies WHERE code = ?')
      const findContact = db.prepare('SELECT 1 AS hit FROM contacts WHERE email = ?')
      const seen = new Set<string>()
      for (const raw of contactFile.rows as unknown as ContactCsvRow[]) {
        const email = normalizeEmail(raw.email)
        const priority = Number(raw.priority || 4)
        const match = String(raw.match || '').trim()
        if (!email || !email.includes('@')) {
          report.contacts.skipped += 1
          continue
        }
        if (match !== 'exact' || !(priority === 1 || priority === 2)) {
          report.contacts.skipped += 1
          continue
        }
        if (seen.has(email)) {
          report.contacts.skipped += 1
          continue
        }
        const company = findCompany2.get<{ id: number }>(String(raw.buyer_id || '').trim())
        if (!company) {
          report.contacts.skipped += 1
          continue
        }
        if (findContact.get<{ hit: number }>(email)) {
          seen.add(email)
          report.contacts.existing = (report.contacts.existing || 0) + 1
          report.contacts.skipped += 1
          continue
        }
        const mxOk = String(raw.mx_ok || '').trim()
        const result = insertContact.run(
          company.id,
          String(raw.name || '').trim(),
          String(raw.title || '').trim(),
          email,
          normalizeDomain(raw.email_domain || email.split('@')[1] || ''),
          match,
          priority,
          String(raw.has_proc_title || '').trim() === '1' ? 1 : 0,
          mxOk === '' ? null : mxOk === '1' ? 1 : 0,
          String(raw.mx_host || '').trim(),
          String(raw.kind || '').trim(),
          String(raw.linkedin || '').trim(),
          String(raw.source_file || '').trim(),
          now,
        )
        if (result.changes > 0) {
          seen.add(email)
          report.contacts.inserted += 1
        } else {
          report.contacts.skipped += 1
        }
      }
    }

    // drafts → messages
    const drafts = readCsvFile(path.join(sourceDir, 'drafts.csv'))
    if (drafts) {
      const insertMessage = db.prepare(
        `INSERT OR IGNORE INTO messages (draft_code, company_id, contact_id, segment, to_email, to_name, to_title,
           company_name, country, subject, body, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      )
      const findCompany3 = db.prepare('SELECT id FROM companies WHERE code = ?')
      const findContact = db.prepare('SELECT id FROM contacts WHERE email = ?')
      const findDraftCode = db.prepare('SELECT 1 AS hit FROM messages WHERE draft_code = ?')
      const dbEmails = new Set<string>(
        db.prepare('SELECT to_email FROM messages').all<{ to_email: string }>().map((r) => r.to_email),
      )
      const emailSeen = new Set<string>(dbEmails)
      for (const raw of drafts.rows as unknown as DraftRow[]) {
        const email = normalizeEmail(raw.to_email)
        if (!email) {
          report.messages.skipped += 1
          continue
        }
        if (emailSeen.has(email)) {
          if (dbEmails.has(email)) report.messages.existing = (report.messages.existing || 0) + 1
          report.messages.skipped += 1
          continue
        }
        if (String(raw.draft_id || '').trim() && findDraftCode.get<{ hit: number }>(String(raw.draft_id).trim())) {
          report.messages.existing = (report.messages.existing || 0) + 1
          report.messages.skipped += 1
          continue
        }
        const company = findCompany3.get<{ id: number }>(String(raw.buyer_id || '').trim())
        const contact = findContact.get<{ id: number }>(email)
        const result = insertMessage.run(
          String(raw.draft_id || '').trim() || null,
          company?.id ?? null,
          contact?.id ?? null,
          ['mining', 'dealer', 'cn'].includes(String(raw.segment)) ? raw.segment : 'mining',
          email,
          String(raw.to_name || '').trim(),
          String(raw.to_title || '').trim(),
          String(raw.company || '').trim(),
          String(raw.country || '').trim(),
          String(raw.subject || '').trim(),
          String(raw.body || ''),
          String(raw.created || now).slice(0, 10) + 'T00:00:00.000Z',
          now,
        )
        if (result.changes > 0) {
          emailSeen.add(email)
          report.messages.inserted += 1
        } else {
          report.messages.skipped += 1
        }
      }
    }

    // sends.csv → 标记已发送 + send_log
    const sends = readCsvFile(path.join(sourceDir, 'sends.csv'))
    if (sends) {
      const findMessage = db.prepare('SELECT id, company_id FROM messages WHERE to_email = ? ORDER BY id ASC LIMIT 1')
      const findLog = db.prepare("SELECT 1 AS hit FROM send_log WHERE to_email = ? AND status = 'sent' LIMIT 1")
      const insertLog = db.prepare(
        `INSERT INTO send_log (message_row_id, to_email, domain, status, error_code, error, duration_ms, message_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, '', ?)`,
      )
      for (const raw of sends.rows) {
        const email = normalizeEmail(raw.email || '')
        if (!email || String(raw.status) !== 'sent') continue
        if (findLog.get<{ hit: number }>(email)) continue
        const message = findMessage.get<{ id: number; company_id: number | null }>(email)
        insertLog.run(
          message?.id ?? null,
          email,
          normalizeDomain(email.split('@')[1] || ''),
          'sent',
          '',
          '',
          String(raw.sent_at || now),
        )
        const sentAt = String(raw.sent_at || now)
        if (message) {
          db.prepare("UPDATE messages SET status = 'sent', sent_at = ? WHERE id = ?").run(sentAt, message.id)
        }
        // 导入「今天已发」的历史时补当日计数，避免今日额度被算多
        if (localDateKey(new Date(sentAt)) === localDateKey()) {
          bumpCounter(db, localDateKey(), 'sent')
        }
        report.sends.imported += 1
      }
    }

    // optout.csv：一行一个邮箱，或带 email 列的 CSV
    const optoutPath = path.join(sourceDir, 'optout.csv')
    if (fs.existsSync(optoutPath)) {
      const parsed = readCsvFile(optoutPath)
      const insertOptout = db.prepare(
        'INSERT OR IGNORE INTO optouts (email, reason, source, created_at) VALUES (?, ?, ?, ?)',
      )
      const emails = new Set<string>()
      if (parsed && parsed.headers.includes('email')) {
        for (const row of parsed.rows) emails.add(normalizeEmail(row.email))
      } else {
        const text = fs.readFileSync(optoutPath, 'utf8').replace(/^\uFEFF/, '')
        for (const line of text.split(/\r?\n/)) {
          const value = line.trim().replace(/^"|"$/g, '')
          if (value && value.includes('@')) emails.add(normalizeEmail(value))
        }
      }
      for (const email of emails) {
        if (!email) continue
        if (insertOptout.run(email, 'CSV 迁移', 'migration', now).changes > 0) report.optouts.imported += 1
      }
    }

    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    report.ok = false
    report.warnings.push(`迁移失败：${(error as Error).message}`)
    return report
  }

  importSenderJson(settings, sourceDir, report)
  settings.set('migration.done', true)
  settings.set('migration.lastRun', nowIso())
  settings.set('migration.sourceDir', sourceDir)
  const finishedAt = nowIso()
  try {
    settings.set('import.lastFiles', JSON.stringify(collectFileState(sourceDir)))
    settings.set(
      'import.lastSummary',
      JSON.stringify({
        at: finishedAt,
        policy,
        sourceDir,
        companies: report.companies.inserted,
        contacts: report.contacts.inserted,
        messages: report.messages.inserted,
        optouts: report.optouts.imported,
      }),
    )
  } catch {
    /* 指纹写入失败不影响导入本身 */
  }
  report.policy = policy
  report.mode = mode
  report.finishedAt = finishedAt
  return report
}



interface ExistingCompanyRow {
  id: number
  name: string
  country: string
  nature: string
  tier: string
  tickets: number | null
  amount_usd: number | null
  last_date: string | null
  product_desc: string
  domain: string
  domain_confidence: string
  status: string
  notes: string
}

/** 与 scan 的字段口径一致：只有真的不同才算 updated。 */
function companyChanged(
  existing: ExistingCompanyRow,
  values: (string | number | null)[],
): boolean {
  const [name, country, nature, tier, tickets, amount, last, product, domain, confidence, status, notes] =
    values
  const sameNumber = (a: unknown, b: unknown) => {
    const av = a === null || a === undefined || a === '' ? null : Number(a)
    const bv = b === null || b === undefined || b === '' ? null : Number(b)
    return av === bv
  }
  return !(
    name === existing.name &&
    country === existing.country &&
    nature === existing.nature &&
    tier === existing.tier &&
    sameNumber(tickets, existing.tickets) &&
    sameNumber(amount, existing.amount_usd) &&
    (last ?? null) === (existing.last_date ?? null) &&
    product === existing.product_desc &&
    domain === existing.domain &&
    confidence === existing.domain_confidence &&
    status === existing.status &&
    notes === existing.notes
  )
}

function importSenderJson(settings: SettingsService, sourceDir: string, report: MigrationReport): void {
  const sender = readJsonFile<Record<string, string>>(path.join(sourceDir, 'sender.json'))
  if (sender) {
    const map: Record<string, string> = {
      sender_name: 'name',
      sender_title: 'title',
      sender_company: 'company',
      sender_address: 'address',
      sender_phone: 'phone',
      sender_email: 'email',
    }
    for (const [from, to] of Object.entries(map)) {
      const value = String(sender[from] || '').trim()
      if (value && !/TODO_/i.test(value) && !settings.get(`sender.${to}`)) settings.set(`sender.${to}`, value)
    }
  }
  const smtp = readJsonFile<Record<string, unknown>>(path.join(sourceDir, 'smtp.json'))
  if (smtp) {
    const assign = (key: string, value: unknown) => {
      if (value === undefined || value === null || value === '') return
      if (!settings.get(key)) settings.set(key, String(value))
    }
    assign('smtp.host', smtp.host)
    assign('smtp.port', smtp.port)
    assign('smtp.user', smtp.user)
    assign('smtp.from', smtp.from)
    assign('smtp.fromName', smtp.from_name)
    assign('imap.host', smtp.imap_host)
    assign('imap.port', smtp.imap_port)
    let passwordImported = false
    if (smtp.password && !settings.hasSecret('smtp.password')) {
      settings.writeSecret('smtp.password', String(smtp.password))
      passwordImported = true
    }
    if (smtp.password && !settings.hasSecret('imap.password')) {
      settings.writeSecret('imap.password', String(smtp.password))
      passwordImported = true
    }
    const senderEmail = String(smtp.from || smtp.user || '')
    if (senderEmail && !settings.get('sender.email')) settings.set('sender.email', senderEmail)
    if (passwordImported) {
      report.warnings.push('已从 smtp.json 导入授权码（已用系统安全存储加密）')
    }
  }
}
