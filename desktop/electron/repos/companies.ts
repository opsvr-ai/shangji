import type { Database } from '../db'
import type { CompanyFacets, CompanyFilters, CompanyListRow, ContactRow, Paged } from '../shared/types'
import { COMPANY_STATUSES } from '../shared/constants'
import { normalizeDomain } from '../shared/util'

const SORT_COLUMNS: Record<string, string> = {
  name: 'c.name',
  country: 'c.country',
  tickets: 'c.tickets',
  amountUsd: 'c.amount_usd',
  lastDate: 'c.last_date',
  contacts: 'contactCount',
}

const COMPANY_SELECT = `
SELECT c.id AS id, c.code AS code, c.name AS name, c.country AS country, c.nature AS nature,
       c.tier AS tier, c.tickets AS tickets, c.amount_usd AS amountUsd, c.last_date AS lastDate,
       c.product_desc AS productDesc, c.domain AS domain, c.domain_confidence AS domainConfidence,
       c.status AS status, c.notes AS notes,
       (SELECT COUNT(*) FROM contacts ct WHERE ct.company_id = c.id AND ct.valid = 1) AS contactCount,
       (SELECT COUNT(*) FROM contacts ct WHERE ct.company_id = c.id AND ct.valid = 1 AND ct.priority = 1) AS priority1,
       (SELECT MAX(m.sent_at) FROM messages m WHERE m.company_id = c.id AND m.status = 'sent') AS lastSentAt
FROM companies c`

const CONTACT_SELECT = `
SELECT id, company_id AS companyId, name, title, email, email_domain AS emailDomain,
       match_type AS matchType, priority, has_proc_title AS hasProcTitle, mx_ok AS mxOk,
       mx_host AS mxHost, kind, linkedin, valid, last_contacted_at AS lastContactedAt
FROM contacts`

interface Where {
  sql: string
  params: unknown[]
}

function buildWhere(filters: CompanyFilters): Where {
  const clauses: string[] = []
  const params: unknown[] = []
  const q = String(filters.q || '').trim()
  if (q) {
    const like = `%${q}%`
    clauses.push('(c.name LIKE ? OR c.code LIKE ? OR c.domain LIKE ? OR c.country LIKE ? OR c.product_desc LIKE ?)')
    params.push(like, like, like, like, like)
  }
  if (filters.status && COMPANY_STATUSES.includes(filters.status as never)) {
    clauses.push('c.status = ?')
    params.push(filters.status)
  }
  if (filters.country) {
    clauses.push('c.country = ?')
    params.push(filters.country)
  }
  if (filters.nature) {
    clauses.push('c.nature = ?')
    params.push(filters.nature)
  }
  if (filters.hasDomain === 'yes') clauses.push("c.domain <> ''")
  if (filters.hasDomain === 'no') clauses.push("c.domain = ''")
  if (filters.onlyWithContacts) {
    clauses.push('EXISTS (SELECT 1 FROM contacts ct WHERE ct.company_id = c.id AND ct.valid = 1)')
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params }
}

export function listCompanies(db: Database, filters: CompanyFilters = {}): Paged<CompanyListRow> {
  const where = buildWhere(filters)
  const page = Math.max(1, Number(filters.page) || 1)
  const pageSize = Math.min(200, Math.max(1, Number(filters.pageSize) || 50))
  const sortColumn = SORT_COLUMNS[filters.sort || 'lastDate'] || 'c.last_date'
  const direction = filters.order === 'asc' ? 'ASC' : 'DESC'
  const rows = db
    .prepare(`${COMPANY_SELECT} ${where.sql} ORDER BY ${sortColumn} ${direction}, c.id ASC LIMIT ? OFFSET ?`)
    .all<CompanyListRow>(...where.params, pageSize, (page - 1) * pageSize)
  const total = db
    .prepare(`SELECT COUNT(*) AS n FROM companies c ${where.sql}`)
    .get<{ n: number }>(...where.params)?.n ?? 0
  return { rows, total }
}

export function companyFacets(db: Database): CompanyFacets {
  const countries = db
    .prepare("SELECT country FROM companies WHERE country <> '' GROUP BY country ORDER BY COUNT(*) DESC, country ASC")
    .all<{ country: string }>()
    .map((r) => r.country)
  const natures = db
    .prepare("SELECT nature FROM companies WHERE nature <> '' GROUP BY nature ORDER BY COUNT(*) DESC, nature ASC")
    .all<{ nature: string }>()
    .map((r) => r.nature)
  const statuses = db
    .prepare('SELECT status AS value, COUNT(*) AS count FROM companies GROUP BY status ORDER BY count DESC')
    .all<{ value: string; count: number }>()
  const total = db.prepare('SELECT COUNT(*) AS n FROM companies').get<{ n: number }>()?.n ?? 0
  return { countries, natures, statuses, total }
}

export function getCompany(db: Database, id: number): CompanyListRow | undefined {
  return db.prepare(`${COMPANY_SELECT} WHERE c.id = ?`).get<CompanyListRow>(id)
}

export interface CompanyPatch {
  name?: string
  country?: string
  nature?: string
  tier?: string
  tickets?: number | null
  amountUsd?: number | null
  lastDate?: string | null
  productDesc?: string
  domain?: string
  domainConfidence?: string
  status?: string
  notes?: string
}

export function updateCompany(db: Database, id: number, patch: CompanyPatch): CompanyListRow | undefined {
  const sets: string[] = []
  const params: unknown[] = []
  const assign = (column: string, value: unknown) => {
    sets.push(`${column} = ?`)
    params.push(value)
  }
  if (patch.name !== undefined) assign('name', patch.name)
  if (patch.country !== undefined) assign('country', patch.country)
  if (patch.nature !== undefined) assign('nature', patch.nature)
  if (patch.tier !== undefined) assign('tier', patch.tier)
  if (patch.tickets !== undefined) assign('tickets', patch.tickets)
  if (patch.amountUsd !== undefined) assign('amount_usd', patch.amountUsd)
  if (patch.lastDate !== undefined) assign('last_date', patch.lastDate)
  if (patch.productDesc !== undefined) assign('product_desc', patch.productDesc)
  if (patch.domain !== undefined) assign('domain', normalizeDomain(patch.domain))
  if (patch.domainConfidence !== undefined) assign('domain_confidence', patch.domainConfidence)
  if (patch.status !== undefined && COMPANY_STATUSES.includes(patch.status as never)) {
    assign('status', patch.status)
  }
  if (patch.notes !== undefined) assign('notes', patch.notes)
  if (!sets.length) return getCompany(db, id)
  assign('updated_at', new Date().toISOString())
  db.prepare(`UPDATE companies SET ${sets.join(', ')} WHERE id = ?`).run(...params, id)
  return getCompany(db, id)
}

export function excludeCompany(db: Database, id: number, reason = '货代/物流，一键排除'): CompanyListRow | undefined {
  const current = getCompany(db, id)
  if (!current) return undefined
  const notes = current.notes ? `${current.notes}；${reason}` : reason
  return updateCompany(db, id, { status: 'excluded', notes })
}

function mapContact(row: ContactRow): ContactRow {
  return {
    ...row,
    hasProcTitle: Boolean(row.hasProcTitle),
    mxOk: row.mxOk === null ? null : Boolean(row.mxOk),
    valid: Boolean(row.valid),
  }
}

export function listContacts(db: Database, companyId: number): ContactRow[] {
  return db
    .prepare(`${CONTACT_SELECT} WHERE company_id = ? ORDER BY priority ASC, (name = '') ASC, id ASC`)
    .all<ContactRow>(companyId)
    .map(mapContact)
}

export function getContact(db: Database, id: number): ContactRow | undefined {
  const row = db.prepare(`${CONTACT_SELECT} WHERE id = ?`).get<ContactRow>(id)
  return row ? mapContact(row) : undefined
}
