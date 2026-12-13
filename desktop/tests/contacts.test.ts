import { describe, expect, it } from 'vitest'
import { addContact, addContacts, updateContact } from '../electron/services/contacts'
import { addCompany, createTestDb } from './helpers'

describe('联系人：手工新增与编辑', () => {
  it('归一化邮箱、判断域名匹配、写入采购职位标记', () => {
    const db = createTestDb()
    const company = addCompany(db, { code: 'B801', domain: 'acme-mining.com' })
    const created = addContact(db, company, {
      email: 'Buyer@ACME-Mining.com',
      name: 'Dana',
      title: 'Procurement Manager',
      priority: 1,
      mxOk: true,
      mxHost: 'mx.acme-mining.com',
      source: 'manual',
    })

    expect(created.email).toBe('buyer@acme-mining.com')
    expect(created.emailDomain).toBe('acme-mining.com')
    expect(created.matchType).toBe('exact')
    expect(created.priority).toBe(1)
    expect(created.hasProcTitle).toBe(true)
    expect(created.mxOk).toBe(true)
    expect(created.valid).toBe(true)
  })

  it('重复邮箱会被拒绝；批量新增跳过重复', () => {
    const db = createTestDb()
    const company = addCompany(db, { code: 'B802', domain: 'acme-mining.com' })
    addContact(db, company, { email: 'buyer@acme-mining.com' })

    expect(() => addContact(db, company, { email: 'BUYER@acme-mining.com' })).toThrow(/已存在/)

    const result = addContacts(db, company, [
      { email: 'buyer@acme-mining.com' },
      { email: 'sales@acme-mining.com' },
      { email: 'not-an-email' },
    ])
    expect(result.added).toBe(1)
    expect(result.skipped).toBe(2)
    expect(result.contacts[0].email).toBe('sales@acme-mining.com')
  })

  it('编辑职位会重算采购标记，可停用联系人', () => {
    const db = createTestDb()
    const company = addCompany(db, { code: 'B803', domain: 'acme-mining.com' })
    const created = addContact(db, company, {
      email: 'buyer@acme-mining.com',
      title: 'Procurement Manager',
      priority: 1,
    })
    const updated = updateContact(db, created.id, { title: 'Sales Manager', valid: false })
    expect(updated.title).toBe('Sales Manager')
    expect(updated.hasProcTitle).toBe(false)
    expect(updated.valid).toBe(false)
    expect(updated.priority).toBe(1)
  })

  it('第三方域名邮箱标记为 other，不参与精确匹配', () => {
    const db = createTestDb()
    const company = addCompany(db, { code: 'B804', domain: 'acme-mining.com' })
    const created = addContact(db, company, { email: 'someone@gmail.com' })
    expect(created.matchType).toBe('other')
  })
})
