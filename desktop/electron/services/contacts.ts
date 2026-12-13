import type { Database } from '../db'
import type { ContactAddResult, ContactCreateInput, ContactPatch, ContactRow } from '../shared/types'
import { domainOf, normalizeDomain, normalizeEmail, nowIso } from '../shared/util'
import { getContact } from '../repos/companies'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PROC_TITLE_RE =
  /procurement|purchas|buyer|sourcing|supply\s*chain|采购|买手|供应链|采购经理|采购总监/i

function clean(value: unknown): string {
  return String(value ?? '').trim()
}

function priorityOf(value: unknown): number {
  const priority = Number(value ?? 2)
  if (!Number.isFinite(priority)) return 2
  return Math.min(4, Math.max(1, Math.round(priority)))
}

function assertEmail(email: string): void {
  if (!EMAIL_RE.test(email)) throw new Error(`邮箱格式不正确：${email || '（空）'}`)
  if (email.length > 254) throw new Error('邮箱过长')
}

/**
 * 手工/网页找邮箱得到的联系人统一从这里入库。
 * 域名匹配只决定 match_type，不直接改 balance 档的优先级——优先级由用户确认。
 */
export function addContact(db: Database, companyId: number, input: ContactCreateInput): ContactRow {
  const company = db
    .prepare('SELECT id, domain FROM companies WHERE id = ?')
    .get<{ id: number; domain: string }>(Number(companyId))
  if (!company) throw new Error('商机不存在')

  const email = normalizeEmail(input.email)
  assertEmail(email)
  const emailDomain = domainOf(email)
  const companyDomain = normalizeDomain(company.domain)
  const matchType = companyDomain && emailDomain === companyDomain ? 'exact' : 'other'
  const title = clean(input.title)
  const priority = priorityOf(input.priority)
  const mxOk =
    input.mxOk === undefined || input.mxOk === null ? null : input.mxOk ? 1 : 0

  try {
    db.prepare(
      `INSERT INTO contacts (company_id, name, title, email, email_domain, match_type, priority,
        has_proc_title, mx_ok, mx_host, kind, linkedin, source_file, valid, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    ).run(
      company.id,
      clean(input.name),
      title,
      email,
      emailDomain,
      matchType,
      priority,
      PROC_TITLE_RE.test(title) ? 1 : 0,
      mxOk,
      clean(input.mxHost),
      clean(input.kind) || 'person',
      clean(input.linkedin),
      clean(input.source) || 'manual',
      nowIso(),
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/UNIQUE/i.test(message)) throw new Error(`邮箱已存在：${email}`)
    throw error
  }

  const id = db.prepare('SELECT id FROM contacts WHERE email = ?').get<{ id: number }>(email)?.id
  const created = id ? getContact(db, id) : undefined
  if (!created) throw new Error('联系人写入失败')
  return created
}

export function addContacts(
  db: Database,
  companyId: number,
  inputs: ContactCreateInput[],
): ContactAddResult {
  const contacts: ContactRow[] = []
  const errors: string[] = []
  for (const input of inputs) {
    try {
      contacts.push(addContact(db, companyId, input))
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error))
    }
  }
  return {
    added: contacts.length,
    skipped: errors.length,
    errors: errors.slice(0, 10),
    contacts,
  }
}

export function updateContact(db: Database, id: number, patch: ContactPatch): ContactRow {
  const current = getContact(db, Number(id))
  if (!current) throw new Error('联系人不存在')

  const next = {
    name: patch.name === undefined ? current.name : clean(patch.name),
    title: patch.title === undefined ? current.title : clean(patch.title),
    priority: patch.priority === undefined ? current.priority : priorityOf(patch.priority),
    linkedin: patch.linkedin === undefined ? current.linkedin : clean(patch.linkedin),
    valid: patch.valid === undefined ? (current.valid ? 1 : 0) : patch.valid ? 1 : 0,
  }
  db.prepare(
    `UPDATE contacts SET name = ?, title = ?, priority = ?, linkedin = ?, valid = ?,
      has_proc_title = ? WHERE id = ?`,
  ).run(
    next.name,
    next.title,
    next.priority,
    next.linkedin,
    next.valid,
    PROC_TITLE_RE.test(next.title) ? 1 : 0,
    current.id,
  )
  const updated = getContact(db, current.id)
  if (!updated) throw new Error('联系人更新失败')
  return updated
}
