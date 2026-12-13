import fs from 'node:fs'
import path from 'node:path'
import type { Database } from '../db'
import type {
  ImportCompanySample,
  ImportFileStat,
  ImportPolicy,
  ImportPreview,
} from '../shared/types'
import { readCsvFile } from './csv'
import { parseOptoutEmails, readStoredFileState, resolveLeadsFiles } from './leadsSource'
import { normalizeDomain, normalizeEmail } from '../shared/util'
import { COMPANY_STATUSES } from '../shared/constants'

const str = (value: unknown): string => String(value ?? '').trim()

function numberString(value: unknown): string {
  const raw = str(value).replace(/,/g, '')
  if (!raw) return ''
  const num = Number(raw)
  return Number.isFinite(num) ? String(Math.round(num * 100) / 100) : ''
}

const COMPANY_FIELDS: { key: string; label: string; csv: (row: Record<string, string>) => string }[] = [
  { key: 'name', label: '公司名', csv: (row) => str(row.company) },
  { key: 'country', label: '国家', csv: (row) => str(row.country) },
  { key: 'nature', label: '性质', csv: (row) => str(row.nature) },
  { key: 'tier', label: '层级', csv: (row) => str(row.tier) },
  { key: 'tickets', label: '票数', csv: (row) => numberString(row.tickets) },
  { key: 'amount_usd', label: '金额', csv: (row) => numberString(row.amount_usd) },
  { key: 'last_date', label: '最近一票', csv: (row) => str(row.last_date) },
  { key: 'product_desc', label: '货描', csv: (row) => str(row.product_desc) },
  { key: 'domain', label: '域名', csv: (row) => normalizeDomain(row.domain) },
  { key: 'domain_confidence', label: '域名置信度', csv: (row) => str(row.domain_confidence) },
  { key: 'status', label: '状态', csv: (row) => str(row.status) || 'needs_domain' },
  { key: 'notes', label: '备注', csv: (row) => str(row.notes) },
]

function dbValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return String(Math.round(value * 100) / 100)
  return String(value).trim()
}

function fileStat(
  key: ImportFileStat['key'],
  label: string,
  file: string,
  stored: Record<string, { mtimeMs: number; size: number }>,
  fallbackRows: number,
): ImportFileStat {
  try {
    const stat = fs.statSync(file)
    const table = readCsvFile(file)
    const rows =
      key === 'optout' ? parseOptoutEmails(file).length : table?.rows.length ?? fallbackRows
    return {
      key,
      label,
      path: file,
      exists: true,
      rows,
      size: stat.size,
      mtime: stat.mtime.toISOString(),
      changed: !stored[key] || stored[key].mtimeMs !== stat.mtimeMs,
    }
  } catch {
    return { key, label, path: file, exists: false, rows: 0, size: 0, mtime: null, changed: false }
  }
}

function readLastImport(db: Database): ImportPreview['lastImport'] {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'import.lastSummary'").get<{ value: string }>()
  if (!row?.value) return null
  try {
    const parsed = JSON.parse(row.value) as Record<string, unknown>
    return {
      at: String(parsed.at || ''),
      policy: (parsed.policy === 'overwrite' ? 'overwrite' : 'keep') as ImportPolicy,
      sourceDir: String(parsed.sourceDir || ''),
      companies: Number(parsed.companies) || 0,
      contacts: Number(parsed.contacts) || 0,
      messages: Number(parsed.messages) || 0,
      optouts: Number(parsed.optouts) || 0,
    }
  } catch {
    return null
  }
}

/**
 * 只读扫描：算出「导入会发生什么」，不写库。
 * 判定基于数据本身（公司字段差异、邮箱/草稿/退订是否已存在），文件指纹只用来提示「有没有新文件」。
 */
export function scanLeads(db: Database, sourceDir: string): ImportPreview {
  const files = resolveLeadsFiles(sourceDir)
  const stored = readStoredFileState(db)
  const warnings: string[] = []

  const buyers = readCsvFile(files.buyers)
  const fileList: ImportFileStat[] = [
    fileStat('buyers', 'buyers.csv', files.buyers, stored, buyers?.rows.length ?? 0),
    fileStat('contacts', '联系人', files.contacts, stored, 0),
    fileStat('drafts', 'drafts.csv', files.drafts, stored, 0),
    fileStat('optout', 'optout.csv', files.optout, stored, 0),
    fileStat('sends', 'sends.csv', files.sends, stored, 0),
  ]

  if (!fs.existsSync(sourceDir)) {
    warnings.push(`目录不存在：${sourceDir}`)
    return emptyPreview(sourceDir, fileList, warnings, readLastImport(db))
  }
  if (!buyers || !buyers.rows.length) {
    warnings.push('缺少 buyers.csv 或文件为空')
    return emptyPreview(sourceDir, fileList, warnings, readLastImport(db))
  }

  const existing = new Map<
    string,
    {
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
  >()
  for (const row of db
    .prepare(
      `SELECT code, name, country, nature, tier, tickets, amount_usd, last_date, product_desc, domain,
              domain_confidence, status, notes FROM companies`,
    )
    .all<Record<string, unknown>>()) {
    existing.set(String(row.code), row as never)
  }

  let newCompanies = 0
  let changedCompanies = 0
  let unchangedCompanies = 0
  let invalidCompanies = 0
  const companySamples: ImportCompanySample[] = []
  const csvCodes = new Set<string>()

  for (const raw of buyers.rows) {
    const code = str(raw.id)
    const name = str(raw.company)
    if (!code || !name) {
      invalidCompanies += 1
      continue
    }
    csvCodes.add(code)
    let status = str(raw.status) || 'needs_domain'
    if (!COMPANY_STATUSES.includes(status as never)) {
      warnings.push(`${code} 的状态「${status}」未知，导入时会按 needs_domain 处理`)
      status = 'needs_domain'
    }
    const record = existing.get(code)
    if (!record) {
      newCompanies += 1
      if (companySamples.length < 8) {
        companySamples.push({ code, name, changedFields: ['新增'], isNew: true })
      }
      continue
    }
    const changedFields: string[] = []
    for (const field of COMPANY_FIELDS) {
      const csvValue = field.key === 'status' ? status : field.csv(raw)
      const current = dbValue((record as unknown as Record<string, unknown>)[field.key])
      if (field.key === 'tickets' || field.key === 'amount_usd') {
        if (csvValue !== current && !(csvValue === '' && current === '')) changedFields.push(field.label)
      } else if (csvValue !== current) {
        changedFields.push(field.label)
      }
    }
    if (changedFields.length) {
      changedCompanies += 1
      if (companySamples.length < 8) {
        companySamples.push({ code, name, changedFields, isNew: false })
      }
    } else {
      unchangedCompanies += 1
    }
  }
  if (invalidCompanies) warnings.push(`${invalidCompanies} 行缺少 id/company，已忽略`)

  // contacts
  const contactFile = readCsvFile(files.contacts)
  const existingEmails = new Set(
    db
      .prepare('SELECT email FROM contacts')
      .all<{ email: string }>()
      .map((row) => normalizeEmail(row.email)),
  )
  let newContacts = 0
  let existingContacts = 0
  let skippedContacts = 0
  let contactTotal = 0
  const contactSamples: ImportPreview['contacts']['samples'] = []
  if (contactFile) {
    contactTotal = contactFile.rows.length
    const seen = new Set<string>()
    for (const raw of contactFile.rows) {
      const email = normalizeEmail(raw.email)
      const priority = Number(raw.priority || 4)
      const eligible =
        Boolean(email) &&
        email.includes('@') &&
        str(raw.match) === 'exact' &&
        (priority === 1 || priority === 2)
      if (!eligible || seen.has(email)) {
        skippedContacts += 1
        continue
      }
      seen.add(email)
      if (existingEmails.has(email)) {
        existingContacts += 1
      } else {
        newContacts += 1
        if (contactSamples.length < 6) {
          contactSamples.push({ email, company: str(raw.company), priority })
        }
      }
    }
    if (contactTotal && skippedContacts > 0) {
      warnings.push(`联系人里 ${skippedContacts} 行是噪声（异域名/非 priority 1–2/重复）`)
    }
  } else {
    warnings.push('缺少 emails_validated.csv / emails.csv')
  }

  // drafts
  const drafts = readCsvFile(files.drafts)
  const existingMessageEmails = new Set(
    db
      .prepare('SELECT to_email FROM messages')
      .all<{ to_email: string }>()
      .map((row) => normalizeEmail(row.to_email)),
  )
  const existingDraftCodes = new Set(
    db
      .prepare('SELECT draft_code FROM messages WHERE draft_code IS NOT NULL')
      .all<{ draft_code: string }>()
      .map((row) => row.draft_code),
  )
  let newDrafts = 0
  let existingDrafts = 0
  let skippedDrafts = 0
  let draftTotal = 0
  const draftSamples: ImportPreview['drafts']['samples'] = []
  if (drafts) {
    draftTotal = drafts.rows.length
    const seen = new Set<string>()
    for (const raw of drafts.rows) {
      const email = normalizeEmail(raw.to_email)
      if (!email) {
        skippedDrafts += 1
        continue
      }
      if (seen.has(email)) {
        skippedDrafts += 1
        continue
      }
      seen.add(email)
      if (existingMessageEmails.has(email) || existingDraftCodes.has(str(raw.draft_id))) {
        existingDrafts += 1
      } else {
        newDrafts += 1
        if (draftSamples.length < 6) {
          draftSamples.push({ draftCode: str(raw.draft_id), toEmail: email, company: str(raw.company) })
        }
      }
    }
  }

  // optouts
  const optoutEmails = parseOptoutEmails(files.optout)
  const existingOptouts = new Set(
    db
      .prepare('SELECT email FROM optouts')
      .all<{ email: string }>()
      .map((row) => normalizeEmail(row.email)),
  )
  const newOptoutList = optoutEmails.filter((email) => !existingOptouts.has(email))
  const existingOptoutCount = optoutEmails.length - newOptoutList.length

  // sends
  const sends = readCsvFile(files.sends)
  const sentEmails = new Set(
    db
      .prepare("SELECT to_email FROM send_log WHERE status = 'sent'")
      .all<{ to_email: string }>()
      .map((row) => normalizeEmail(row.to_email)),
  )
  const newSentEmails = new Set<string>()
  if (sends) {
    for (const raw of sends.rows) {
      const email = normalizeEmail(raw.email)
      if (!email || str(raw.status) !== 'sent') continue
      if (!sentEmails.has(email)) newSentEmails.add(email)
    }
  }

  const lastImport = readLastImport(db)
  const needsImport =
    newCompanies + newContacts + newDrafts + newOptoutList.length + newSentEmails.size > 0

  return {
    sourceDir,
    files: fileList,
    companies: {
      newCount: newCompanies,
      changedCount: changedCompanies,
      unchangedCount: unchangedCompanies,
      total: buyers.rows.length,
      samples: companySamples,
    },
    contacts: {
      newCount: newContacts,
      existingCount: existingContacts,
      skipped: skippedContacts,
      total: contactTotal,
      samples: contactSamples,
    },
    drafts: {
      newCount: newDrafts,
      existingCount: existingDrafts,
      skipped: skippedDrafts,
      total: draftTotal,
      samples: draftSamples,
    },
    optouts: {
      newCount: newOptoutList.length,
      existingCount: existingOptoutCount,
      total: optoutEmails.length,
      samples: newOptoutList.slice(0, 6),
    },
    sends: { newCount: newSentEmails.size, total: sends?.rows.length ?? 0 },
    warnings: warnings.slice(0, 12),
    needsImport,
    lastImport,
  }
}

function emptyPreview(
  sourceDir: string,
  files: ImportFileStat[],
  warnings: string[],
  lastImport: ImportPreview['lastImport'],
): ImportPreview {
  return {
    sourceDir,
    files,
    companies: { newCount: 0, changedCount: 0, unchangedCount: 0, total: 0, samples: [] },
    contacts: { newCount: 0, existingCount: 0, skipped: 0, total: 0, samples: [] },
    drafts: { newCount: 0, existingCount: 0, skipped: 0, total: 0, samples: [] },
    optouts: { newCount: 0, existingCount: 0, total: 0, samples: [] },
    sends: { newCount: 0, total: 0 },
    warnings,
    needsImport: false,
    lastImport,
  }
}
