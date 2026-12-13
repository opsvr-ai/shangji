import type { Database } from '../db'
import type { CompanyListRow } from '../shared/types'
import { normalizeDomain } from '../shared/util'
import { COMPANY_STATUSES } from '../shared/constants'
import { getCompany } from './companies'

export interface NewCompany {
  code?: string
  name: string
  country?: string
  nature?: string
  tier?: string
  domain?: string
  domainConfidence?: string
  status?: string
  productDesc?: string
  notes?: string
}

export function createCompany(db: Database, input: NewCompany): CompanyListRow | undefined {
  const name = String(input.name || '').trim()
  if (!name) return undefined
  const code = String(input.code || '').trim() || `M${Date.now().toString().slice(-6)}`
  let status = String(input.status || 'needs_domain').trim()
  if (!COMPANY_STATUSES.includes(status as never)) status = 'needs_domain'
  const now = new Date().toISOString()
  try {
    const result = db
      .prepare(
        `INSERT INTO companies (code, name, country, nature, tier, tickets, amount_usd, last_date,
          product_desc, domain, domain_confidence, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        code,
        name,
        String(input.country || '').trim(),
        String(input.nature || '').trim(),
        String(input.tier || '').trim(),
        String(input.productDesc || '').trim(),
        normalizeDomain(input.domain || ''),
        String(input.domainConfidence || '').trim(),
        status,
        String(input.notes || '').trim(),
        now,
        now,
      )
    return getCompany(db, result.lastInsertRowid)
  } catch (error) {
    if (String(error).includes('UNIQUE')) return undefined
    throw error
  }
}
