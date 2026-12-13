import { describe, expect, it } from 'vitest'
import { addCompany, addContact, addMessage, createTestDb, createTestSettings } from './helpers'
import { rerenderMessages } from '../electron/services/rerender'
import { getMessage } from '../electron/repos/messages'

describe('按当前模板重渲染', () => {
  it('把迁移草稿里的 TODO_ 换成当前发件人信息', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const company = addCompany(db, { code: 'B501', name: 'Rerender Mining', domain: 'rerender.example.com' })
    const contact = addContact(db, company, { email: 'buyer@rerender.example.com', name: 'Dennis Llangari' })
    const message = addMessage(db, company, contact, 'buyer@rerender.example.com', {
      body: 'Dear {first},\n\nTODO_你的英文名 · {sender_company}\n',
    })

    const result = rerenderMessages(db, settings, [message])
    expect(result.updated).toBe(1)
    const row = getMessage(db, message)
    expect(row?.body).not.toContain('TODO_')
    expect(row?.body).toContain('Li Wei')
    expect(row?.body).toContain('Tianjin Greentag')
  })

  it('模板停用时跳过并给原因', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const company = addCompany(db, { code: 'B502', domain: 'off.example.com' })
    const contact = addContact(db, company, { email: 'buyer@off.example.com' })
    const message = addMessage(db, company, contact, 'buyer@off.example.com')
    db.prepare("UPDATE templates SET enabled = 0 WHERE segment = 'mining'").run()

    const result = rerenderMessages(db, settings, [message])
    expect(result.updated).toBe(0)
    expect(result.skipped[0].reason).toContain('未启用')
  })
})
