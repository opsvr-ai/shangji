import type { Database } from '../db'
import type { MessageFilters, MessageRow } from '../shared/types'

const SELECT = `
SELECT m.id AS id, m.draft_code AS draftCode, m.company_id AS companyId, m.contact_id AS contactId,
       m.segment AS segment, m.to_email AS toEmail, m.to_name AS toName, m.to_title AS toTitle,
       m.company_name AS companyName, m.country AS country, m.subject AS subject, m.body AS body,
       m.status AS status, m.error AS error, m.error_code AS errorCode, m.message_id AS messageId,
       m.approved_at AS approvedAt, m.sent_at AS sentAt, m.created_at AS createdAt
FROM messages m`

export interface MessageSendContext extends MessageRow {
  companyDomain: string
  contactValid: number
  contactMatch: string
  contactPriority: number
  contactEmail: string
}

export function listMessages(db: Database, filters: MessageFilters = {}): { rows: MessageRow[]; total: number } {
  const clauses: string[] = []
  const params: unknown[] = []
  if (filters.status) {
    clauses.push('m.status = ?')
    params.push(filters.status)
  }
  const q = String(filters.q || '').trim()
  if (q) {
    clauses.push('(m.company_name LIKE ? OR m.to_email LIKE ? OR m.subject LIKE ?)')
    params.push(`%${q}%`, `%${q}%`, `%${q}%`)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const page = Math.max(1, Number(filters.page) || 1)
  const pageSize = Math.min(200, Math.max(1, Number(filters.pageSize) || 50))
  const rows = db
    .prepare(
      `${SELECT} ${where}
       ORDER BY CASE m.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, m.id ASC
       LIMIT ? OFFSET ?`,
    )
    .all<MessageRow>(...params, pageSize, (page - 1) * pageSize)
  const total =
    db.prepare(`SELECT COUNT(*) AS n FROM messages m ${where}`).get<{ n: number }>(...params)?.n ?? 0
  return { rows, total }
}

export function getMessage(db: Database, id: number): MessageRow | undefined {
  return db.prepare(`${SELECT} WHERE m.id = ?`).get<MessageRow>(id)
}

export function getMessages(db: Database, ids: number[]): MessageRow[] {
  if (!ids.length) return []
  const placeholders = ids.map(() => '?').join(',')
  return db.prepare(`${SELECT} WHERE m.id IN (${placeholders})`).all<MessageRow>(...ids)
}

export function getSendContext(db: Database, id: number): MessageSendContext | undefined {
  return db
    .prepare(
      `SELECT m.id AS id, m.draft_code AS draftCode, m.company_id AS companyId, m.contact_id AS contactId,
              m.segment AS segment, m.to_email AS toEmail, m.to_name AS toName, m.to_title AS toTitle,
              m.company_name AS companyName, m.country AS country, m.subject AS subject, m.body AS body,
              m.status AS status, m.error AS error, m.error_code AS errorCode, m.message_id AS messageId,
              m.approved_at AS approvedAt, m.sent_at AS sentAt, m.created_at AS createdAt,
              COALESCE(c.domain, '') AS companyDomain, COALESCE(ct.valid, 0) AS contactValid,
              COALESCE(ct.match_type, '') AS contactMatch, COALESCE(ct.priority, 9) AS contactPriority,
              COALESCE(ct.email, m.to_email) AS contactEmail
       FROM messages m
       LEFT JOIN companies c ON c.id = m.company_id
       LEFT JOIN contacts ct ON ct.id = m.contact_id
       WHERE m.id = ?`,
    )
    .get<MessageSendContext>(id)
}

export function messageCounts(db: Database): Record<string, number> {
  const rows = db
    .prepare('SELECT status, COUNT(*) AS n FROM messages GROUP BY status')
    .all<{ status: string; n: number }>()
  const out: Record<string, number> = {}
  for (const row of rows) out[row.status] = row.n
  return out
}

export interface NewMessage {
  companyId: number
  contactId: number
  templateId: number
  segment: string
  toEmail: string
  toName: string
  toTitle: string
  companyName: string
  country: string
  subject: string
  body: string
  status: 'pending' | 'approved'
}

export function insertMessage(db: Database, message: NewMessage): number {
  const now = new Date().toISOString()
  const nextId = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM messages').get<{ n: number }>()?.n ?? 1
  const draftCode = `D${String(nextId).padStart(4, '0')}`
  const result = db
    .prepare(
      `INSERT INTO messages (draft_code, company_id, contact_id, template_id, segment, to_email, to_name,
        to_title, company_name, country, subject, body, status, approved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      draftCode,
      message.companyId,
      message.contactId,
      message.templateId,
      message.segment,
      message.toEmail,
      message.toName,
      message.toTitle,
      message.companyName,
      message.country,
      message.subject,
      message.body,
      message.status,
      message.status === 'approved' ? now : null,
      now,
      now,
    )
  return result.lastInsertRowid
}

export function updateMessageContent(db: Database, id: number, subject: string, body: string): MessageRow | undefined {
  db.prepare('UPDATE messages SET subject = ?, body = ?, updated_at = ? WHERE id = ?').run(
    subject,
    body,
    new Date().toISOString(),
    id,
  )
  return getMessage(db, id)
}

export function approveMessage(db: Database, id: number): MessageRow | undefined {
  const now = new Date().toISOString()
  db.prepare("UPDATE messages SET status = 'approved', approved_at = ?, updated_at = ? WHERE id = ?").run(
    now,
    now,
    id,
  )
  return getMessage(db, id)
}

export function skipMessage(db: Database, id: number, reason = ''): MessageRow | undefined {
  db.prepare("UPDATE messages SET status = 'skipped', error = ?, updated_at = ? WHERE id = ?").run(
    reason,
    new Date().toISOString(),
    id,
  )
  return getMessage(db, id)
}

export function markSending(db: Database, id: number): void {
  db.prepare("UPDATE messages SET status = 'sending', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id)
}

export function markSent(db: Database, id: number, messageId: string): void {
  const now = new Date().toISOString()
  db.prepare(
    "UPDATE messages SET status = 'sent', sent_at = ?, message_id = ?, error = '', error_code = '', updated_at = ? WHERE id = ?",
  ).run(now, messageId, now, id)
}

export function markFailed(db: Database, id: number, error: string, errorCode: string): void {
  db.prepare(
    "UPDATE messages SET status = 'failed', error = ?, error_code = ?, updated_at = ? WHERE id = ?",
  ).run(error.slice(0, 500), errorCode, new Date().toISOString(), id)
}

export function sentEmailExists(db: Database, email: string): boolean {
  const row = db
    .prepare("SELECT 1 AS hit FROM send_log WHERE to_email = ? AND status = 'sent' LIMIT 1")
    .get<{ hit: number }>(email)
  return Boolean(row)
}

export function sentCompanyExists(db: Database, companyId: number): boolean {
  const row = db
    .prepare("SELECT 1 AS hit FROM messages WHERE company_id = ? AND status = 'sent' LIMIT 1")
    .get<{ hit: number }>(companyId)
  return Boolean(row)
}

export function domainSentSince(db: Database, domain: string, sinceIso: string): number {
  return (
    db
      .prepare("SELECT COUNT(*) AS n FROM send_log WHERE status = 'sent' AND domain = ? AND created_at >= ?")
      .get<{ n: number }>(domain, sinceIso)?.n ?? 0
  )
}

export function todayCounter(db: Database, day: string): { sent: number; failed: number; bounced: number } {
  const row = db
    .prepare('SELECT sent, failed, bounced FROM send_counters WHERE day = ?')
    .get<{ sent: number; failed: number; bounced: number }>(day)
  return row ?? { sent: 0, failed: 0, bounced: 0 }
}

const COUNTER_FIELDS = new Set(['sent', 'failed', 'bounced'])

export function bumpCounter(db: Database, day: string, field: 'sent' | 'failed' | 'bounced'): void {
  const column = COUNTER_FIELDS.has(field) ? field : 'sent'
  db.prepare(
    `INSERT INTO send_counters (day, ${column}) VALUES (?, 1)
     ON CONFLICT(day) DO UPDATE SET ${column} = ${column} + 1`,
  ).run(day)
}

export interface SendLogRow {
  messageRowId: number
  toEmail: string
  domain: string
  status: 'sent' | 'failed' | 'blocked'
  errorCode: string
  error: string
  durationMs: number
  messageId: string
}

export function insertSendLog(db: Database, row: SendLogRow): void {
  db.prepare(
    `INSERT INTO send_log (message_row_id, to_email, domain, status, error_code, error, duration_ms, message_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.messageRowId,
    row.toEmail,
    row.domain,
    row.status,
    row.errorCode,
    row.error.slice(0, 500),
    row.durationMs,
    row.messageId,
    new Date().toISOString(),
  )
}
