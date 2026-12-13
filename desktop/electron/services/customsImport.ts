import type { Database } from '../db'
import type { CustomsBuyerRow, CustomsImportResult, CustomsQueryInput, CustomsRunRow } from '../shared/types'
import { nowIso } from '../shared/util'

interface ExistingCompany {
  id: number
  name: string
  tickets: number | null
  amount_usd: number | null
  last_date: string | null
  notes: string
}

function sourceNote(query: CustomsQueryInput): string {
  const parts = [
    '易查云海关数据',
    '中国出口',
    `HS ${query.hsCode}`,
    `${query.dateFrom}~${query.dateTo}`,
  ]
  if (query.countryCode) parts.push(`目的国 ${query.countryCode}`)
  return parts.join(' · ')
}

function nextCustomsCode(db: Database): string {
  const rows = db.prepare("SELECT code FROM companies WHERE code LIKE 'Y%'").all<{ code: string }>()
  let max = 0
  for (const row of rows) {
    const match = /^Y(\d+)$/.exec(row.code)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `Y${String(max + 1).padStart(3, '0')}`
}

function newer(a: string | null, b: string): string {
  if (!a) return b
  return b > a ? b : a
}

/**
 * 把易查云采购商写进商机库。已存在公司只补贸易指标，不动用户改过的域名/状态/联系人优先级。
 */
export function importCustomsBuyers(
  db: Database,
  query: CustomsQueryInput,
  inputRows: CustomsBuyerRow[],
): CustomsImportResult {
  const errors: string[] = []
  let inserted = 0
  let updated = 0
  let skipped = 0
  const seen = new Set<string>()
  const findCompany = db.prepare(
    'SELECT id, name, tickets, amount_usd, last_date, notes FROM companies WHERE lower(name) = lower(?) LIMIT 1',
  )
  const insertCompany = db.prepare(
    `INSERT INTO companies (code, name, country, nature, tier, tickets, amount_usd, last_date,
      product_desc, domain, domain_confidence, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, '待核实', 'B', ?, ?, ?, ?, '', '', 'needs_domain', ?, ?, ?)`,
  )
  const updateCompany = db.prepare(
    `UPDATE companies SET tickets = ?, amount_usd = ?, last_date = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
  )
  const created = nowIso()
  const note = sourceNote(query)

  db.exec('BEGIN IMMEDIATE')
  try {
    for (const row of inputRows) {
      const name = String(row.name || '').trim()
      if (!name || !row.country) {
        skipped += 1
        continue
      }
      const key = `${name.toLowerCase()}|${row.country.toLowerCase()}`
      if (seen.has(key)) {
        skipped += 1
        continue
      }
      seen.add(key)
      const existing = findCompany.get(name) as ExistingCompany | undefined
      if (existing) {
        const tickets = Math.max(Number(existing.tickets || 0), Number(row.count || 0))
        const amount = Math.max(Number(existing.amount_usd || 0), Number(row.amountUsd || 0))
        const lastDate = newer(existing.last_date, row.lastDate || '')
        const hasNote = existing.notes.includes('易查云海关数据')
        const nextNotes = hasNote ? existing.notes : `${existing.notes ? `${existing.notes}；` : ''}${note}`
        const changed =
          tickets !== Number(existing.tickets || 0) ||
          amount !== Number(existing.amount_usd || 0) ||
          lastDate !== (existing.last_date || '') ||
          nextNotes !== existing.notes
        if (changed) {
          updateCompany.run(tickets || null, amount || null, lastDate || null, nextNotes, created, existing.id)
          updated += 1
        } else {
          skipped += 1
        }
        continue
      }
      insertCompany.run(
        nextCustomsCode(db),
        name,
        row.country,
        row.count || 0,
        row.amountUsd || 0,
        row.lastDate || null,
        `HS ${query.hsCode}`,
        note,
        created,
        created,
      )
      inserted += 1
    }
    const run = db
      .prepare(
        `INSERT INTO customs_runs (hs_code, country_code, date_from, date_to, data_type, total,
          fetched, inserted, updated, skipped, status, error, created_at)
         VALUES (?, ?, ?, ?, '02', ?, ?, ?, ?, ?, 'ok', '', ?)`,
      )
      .run(
        query.hsCode,
        query.countryCode || '',
        query.dateFrom,
        query.dateTo,
        inputRows.length,
        inputRows.length,
        inserted,
        updated,
        skipped,
        created,
      )
    db.exec('COMMIT')
    return { runId: Number(run.lastInsertRowid), inserted, updated, skipped, errors }
  } catch (error) {
    db.exec('ROLLBACK')
    errors.push(error instanceof Error ? error.message : String(error))
    // 失败也留一条运行记录，方便在历史里排查。
    try {
      const row = db
        .prepare(
          `INSERT INTO customs_runs (hs_code, country_code, date_from, date_to, data_type, total,
            fetched, inserted, updated, skipped, status, error, created_at)
           VALUES (?, ?, ?, ?, '02', 0, 0, 0, 0, 0, 'error', ?, ?)`,
        )
        .run(query.hsCode, query.countryCode || '', query.dateFrom, query.dateTo, errors[0], created)
      return { runId: Number(row.lastInsertRowid), inserted: 0, updated: 0, skipped: 0, errors }
    } catch {
      return { runId: 0, inserted: 0, updated: 0, skipped: 0, errors }
    }
  }
}

export function listCustomsRuns(db: Database, limit = 10): CustomsRunRow[] {
  return db
    .prepare(
      `SELECT id, hs_code AS hsCode, country_code AS countryCode, date_from AS dateFrom,
              date_to AS dateTo, data_type AS dataType, total, fetched, inserted, updated,
              skipped, status, error, created_at AS createdAt
       FROM customs_runs ORDER BY id DESC LIMIT ?`,
    )
    .all<CustomsRunRow>(Math.min(50, Math.max(1, limit)))
}
