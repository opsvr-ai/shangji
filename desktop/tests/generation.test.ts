import { describe, expect, it } from 'vitest'
import { addCompany, addContact, createTestDb, createTestSettings } from './helpers'
import { generateDrafts } from '../electron/services/generation'

describe('生成待审队列（平衡档）', () => {
  it('priority 1 自动通过，priority 2 进人工；一封一公司', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)

    const p1Company = addCompany(db, { code: 'B101', name: 'Auto Approve Mining', domain: 'auto.example.com' })
    addContact(db, p1Company, { email: 'buyer@auto.example.com', priority: 1 })
    const p2Company = addCompany(db, { code: 'B102', name: 'Manual Review Co', domain: 'manual.example.com' })
    addContact(db, p2Company, { email: 'buyer@manual.example.com', priority: 2, name: '' })
    const excluded = addCompany(db, { code: 'B103', name: 'Excluded Freight', domain: 'freight.example.com', status: 'excluded' })
    addContact(db, excluded, { email: 'buyer@freight.example.com', priority: 1 })
    addCompany(db, { code: 'B104', name: 'No Contacts Co', domain: 'nocontact.example.com' })

    const result = generateDrafts(db, settings, 'balanced')
    expect(result.created).toBe(2)
    expect(result.autoApproved).toBe(1)
    expect(result.pending).toBe(1)

    const rows = db.prepare('SELECT status, to_email FROM messages ORDER BY id').all<{ status: string; to_email: string }>()
    expect(rows).toEqual([
      { status: 'approved', to_email: 'buyer@auto.example.com' },
      { status: 'pending', to_email: 'buyer@manual.example.com' },
    ])
    expect(result.skipped.map((item) => item.company)).toContain('No Contacts Co')
    const excludedRows = db
      .prepare("SELECT COUNT(*) AS n FROM messages WHERE company_name = 'Excluded Freight'")
      .get<{ n: number }>()?.n
    expect(excludedRows).toBe(0)
  })

  it('同一公司只生成一封，重复运行不重复生成', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const companyId = addCompany(db, { code: 'B201', domain: 'dup.example.com' })
    addContact(db, companyId, { email: 'a@dup.example.com', priority: 1 })
    addContact(db, companyId, { email: 'b@dup.example.com', priority: 1 })

    expect(generateDrafts(db, settings, 'balanced').created).toBe(1)
    expect(generateDrafts(db, settings, 'balanced').created).toBe(0)
    expect(db.prepare('SELECT COUNT(*) AS n FROM messages').get<{ n: number }>()?.n).toBe(1)
  })

  it('保守档：priority 1 也要人工通过', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const companyId = addCompany(db, { code: 'B301', domain: 'conservative.example.com' })
    addContact(db, companyId, { email: 'buyer@conservative.example.com', priority: 1 })

    const result = generateDrafts(db, settings, 'conservative')
    expect(result.autoApproved).toBe(0)
    expect(result.pending).toBe(1)
  })

  it('退订邮箱不会被生成', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const companyId = addCompany(db, { code: 'B401', domain: 'optout.example.com' })
    addContact(db, companyId, { email: 'buyer@optout.example.com', priority: 1 })
    db.prepare("INSERT INTO optouts (email, reason, source, created_at) VALUES (?, ?, 'test', ?)").run(
      'buyer@optout.example.com',
      '退订',
      new Date().toISOString(),
    )
    const result = generateDrafts(db, settings, 'balanced')
    expect(result.created).toBe(0)
    expect(result.skipped[0].reason).toContain('退订')
  })
})
