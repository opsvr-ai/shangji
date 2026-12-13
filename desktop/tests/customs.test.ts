import { describe, expect, it } from 'vitest'
import { buildBuyerQuery, normalizeBuyerRows } from '../electron/services/tradeai'
import { importCustomsBuyers, listCustomsRuns } from '../electron/services/customsImport'
import { addCompany, createTestDb } from './helpers'

const query = {
  hsCode: '29309020',
  countryCode: 'pe',
  dateFrom: '2025-01-01',
  dateTo: '2025-12-31',
  limit: 300,
}

describe('易查云海关数据', () => {
  it('构造采购商聚合请求：HS、日期、目的国、中国出口', () => {
    const body = buildBuyerQuery(query, 2, 100)
    expect(body.dataType).toBe('02')
    expect(body.merchantType).toBe(1)
    expect(body.fieldAssociation).toBe(1)
    expect(body.current).toBe(2)
    expect(body.pageSize).toBe(100)
    expect(body.conditionList).toEqual([
      { type: 4, field: 'hs_code', content: ['29309020'] },
      { type: 2, field: 'query_date', content: ['2025-01-01', '2025-12-31'] },
      { type: 1, field: 'destination_country_code', content: ['PE'] },
    ])
  })

  it('清洗采购商字段，兼容不同响应命名', () => {
    const rows = normalizeBuyerRows([
      { merchantId: 'M1', merchantName: 'Minera Test', countryName: '秘鲁', count: 3, valueSum: 1000, latestDate: '2026-01-01' },
      { name: 'Dealer Test', country: '智利', tradeCount: 2, amount: 500 },
      { merchantName: '' },
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ name: 'Minera Test', country: '秘鲁', count: 3, amountUsd: 1000 })
    expect(rows[1]).toMatchObject({ name: 'Dealer Test', country: '智利', count: 2, amountUsd: 500 })
    expect(normalizeBuyerRows([{ merchantName: 'Mexico Buyer', countryName: 'Mexico' }])[0].country).toBe('墨西哥')
  })

  it('导入新采购商为待补域名，不覆盖已有公司的域名/状态', () => {
    const db = createTestDb()
    const existing = addCompany(db, { code: 'B900', name: 'Existing Buyer', domain: 'existing.com', status: 'done' })
    db.prepare('UPDATE companies SET tickets = 0, amount_usd = 0 WHERE id = ?').run(existing)
    const first = importCustomsBuyers(db, query, [
      { merchantId: 'M1', name: 'New Buyer', country: '秘鲁', count: 4, amountUsd: 800, lastDate: '2026-03-01' },
      { merchantId: 'M2', name: 'Existing Buyer', country: '秘鲁', count: 9, amountUsd: 2000, lastDate: '2026-04-01' },
    ])
    expect(first.inserted).toBe(1)
    expect(first.updated).toBe(1)
    const created = db.prepare("SELECT code, status, domain, notes FROM companies WHERE name = 'New Buyer'").get<{
      code: string
      status: string
      domain: string
      notes: string
    }>()
    expect(created?.code).toBe('Y001')
    expect(created?.status).toBe('needs_domain')
    expect(created?.domain).toBe('')
    expect(created?.notes).toContain('易查云海关数据')

    const old = db
      .prepare('SELECT domain, status, tickets FROM companies WHERE id = ?')
      .get<{ domain: string; status: string; tickets: number }>(existing)
    expect(old?.domain).toBe('existing.com')
    expect(old?.status).toBe('done')
    expect(old?.tickets).toBe(9)

    const second = importCustomsBuyers(db, query, [
      { merchantId: 'M1', name: 'New Buyer', country: '秘鲁', count: 5, amountUsd: 900, lastDate: '2026-05-01' },
    ])
    expect(second.inserted).toBe(0)
    expect(second.updated).toBe(1)
    expect(listCustomsRuns(db)[0].status).toBe('ok')
    expect(db.prepare("SELECT COUNT(*) AS n FROM companies WHERE name = 'New Buyer'").get<{ n: number }>()?.n).toBe(1)
  })
})
