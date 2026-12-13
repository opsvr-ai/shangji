import type { Database } from '../db'
import type { InboundRow, InboxFilters } from '../shared/types'
import { normalizeEmail } from '../shared/util'

export interface InboundInsert {
  remoteUid: string
  messageId: string
  fromEmail: string
  fromName: string
  subject: string
  snippet: string
  body: string
  category: string
  receivedAt: string
  contactId: number | null
  companyId: number | null
  replyToMessageRowId: number | null
}

export function insertInbound(db: Database, row: InboundInsert): boolean {
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO inbound (remote_uid, message_id, from_email, from_name, subject, snippet, body,
        category, received_at, is_read, contact_id, company_id, reply_to_message_row_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    )
    .run(
      row.remoteUid,
      row.messageId,
      normalizeEmail(row.fromEmail),
      row.fromName,
      row.subject,
      row.snippet,
      row.body,
      row.category,
      row.receivedAt,
      row.contactId,
      row.companyId,
      row.replyToMessageRowId,
      new Date().toISOString(),
    )
  return result.changes > 0
}

const SELECT = `
SELECT i.id AS id, i.message_id AS messageId, i.from_email AS fromEmail, i.from_name AS fromName,
       i.subject AS subject, i.snippet AS snippet, i.body AS body, i.category AS category,
       i.received_at AS receivedAt, i.is_read AS isRead, i.contact_id AS contactId, i.company_id AS companyId,
       COALESCE(c.name, '') AS companyName, COALESCE(ct.name, '') AS contactName
FROM inbound i
LEFT JOIN companies c ON c.id = i.company_id
LEFT JOIN contacts ct ON ct.id = i.contact_id`

function mapRow(row: Record<string, unknown>): InboundRow {
  return { ...(row as unknown as InboundRow), isRead: Boolean(row.isRead) }
}

export function listInbound(db: Database, filters: InboxFilters = {}): { rows: InboundRow[]; total: number } {
  const clauses: string[] = []
  const params: unknown[] = []
  if (filters.category) {
    clauses.push('i.category = ?')
    params.push(filters.category)
  }
  if (filters.unreadOnly) clauses.push('i.is_read = 0')
  const q = String(filters.q || '').trim()
  if (q) {
    clauses.push('(i.subject LIKE ? OR i.from_email LIKE ? OR i.from_name LIKE ? OR i.snippet LIKE ?)')
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const page = Math.max(1, Number(filters.page) || 1)
  const pageSize = Math.min(200, Math.max(1, Number(filters.pageSize) || 50))
  const rows = db
    .prepare(`${SELECT} ${where} ORDER BY i.received_at DESC, i.id DESC LIMIT ? OFFSET ?`)
    .all<Record<string, unknown>>(...params, pageSize, (page - 1) * pageSize)
    .map(mapRow)
  const total =
    db.prepare(`SELECT COUNT(*) AS n FROM inbound i ${where}`).get<{ n: number }>(...params)?.n ?? 0
  return { rows, total }
}

export function getInbound(db: Database, id: number): InboundRow | undefined {
  const row = db.prepare(`${SELECT} WHERE i.id = ?`).get<Record<string, unknown>>(id)
  return row ? mapRow(row) : undefined
}

export function markInboundRead(db: Database, id: number, read: boolean): void {
  db.prepare('UPDATE inbound SET is_read = ? WHERE id = ?').run(read ? 1 : 0, id)
}

export function markAllInboundRead(db: Database): number {
  return db.prepare('UPDATE inbound SET is_read = 1 WHERE is_read = 0').run().changes
}

export function unreadCount(db: Database): number {
  return db.prepare('SELECT COUNT(*) AS n FROM inbound WHERE is_read = 0').get<{ n: number }>()?.n ?? 0
}

export function inboxCounts(db: Database): Record<string, number> {
  const rows = db
    .prepare('SELECT category, COUNT(*) AS n FROM inbound GROUP BY category')
    .all<{ category: string; n: number }>()
  const out: Record<string, number> = { all: 0, unread: 0 }
  for (const row of rows) {
    out[row.category] = row.n
    out.all += row.n
  }
  out.unread = unreadCount(db)
  return out
}

export function insertOptout(db: Database, email: string, reason: string, source = 'manual'): boolean {
  const result = db
    .prepare('INSERT OR IGNORE INTO optouts (email, reason, source, created_at) VALUES (?, ?, ?, ?)')
    .run(normalizeEmail(email), reason, source, new Date().toISOString())
  return result.changes > 0
}

export function optoutEmails(db: Database): Set<string> {
  const rows = db.prepare('SELECT email FROM optouts').all<{ email: string }>()
  return new Set(rows.map((r) => normalizeEmail(r.email)))
}

export function isOptout(db: Database, email: string): boolean {
  return Boolean(db.prepare('SELECT 1 AS hit FROM optouts WHERE email = ?').get(normalizeEmail(email)))
}

export function contactByEmail(db: Database, email: string): { id: number; companyId: number; name: string } | undefined {
  return db
    .prepare('SELECT id, company_id AS companyId, name FROM contacts WHERE email = ?')
    .get<{ id: number; companyId: number; name: string }>(normalizeEmail(email))
}

export function messageByMessageId(
  db: Database,
  messageId: string,
): { id: number; companyId: number | null; contactId: number | null } | undefined {
  const cleaned = String(messageId || '').trim()
  if (!cleaned) return undefined
  return db
    .prepare('SELECT id, company_id AS companyId, contact_id AS contactId FROM messages WHERE message_id = ?')
    .get<{ id: number; companyId: number | null; contactId: number | null }>(cleaned)
}

export function setContactValid(db: Database, contactId: number, valid: boolean): void {
  db.prepare('UPDATE contacts SET valid = ? WHERE id = ?').run(valid ? 1 : 0, contactId)
}

export function touchContact(db: Database, contactId: number): void {
  db.prepare('UPDATE contacts SET last_contacted_at = ? WHERE id = ?').run(new Date().toISOString(), contactId)
}
