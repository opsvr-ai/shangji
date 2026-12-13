import { describe, expect, it } from 'vitest'
import { runCustomsAutomation } from '../electron/services/customsAutomation'
import type { TradeAiService } from '../electron/services/tradeai'
import type { Mailer } from '../electron/services/mailer'
import { createTestDb, createTestSettings } from './helpers'

function fakeTradeAi(): TradeAiService {
  return {
    query: async () => ({
      total: 1,
      rows: [
        {
          merchantId: 'M-1',
          name: 'IANA Test Buyer',
          country: '美国',
          count: 2,
          amountUsd: 5000,
          lastDate: '2026-01-01',
        },
      ],
      warnings: [],
      query: { hsCode: '29309020', dateFrom: '2025-01-01', dateTo: '2026-01-01', limit: 5 },
      source: 'merchant',
    }),
    enterpriseInfo: async () => ({
      website: 'www.iana.org',
      email: 'iana@iana.org',
      name: 'IANA',
      country: '美国',
    }),
    mineEmails: async () => [
      { name: 'Procurement Lead', position: 'Procurement Manager', email: 'purchasing@iana.org', phoneNumber: '' },
      { name: 'Noise', position: 'Developer', email: 'noise@gmail.com', phoneNumber: '' },
    ],
  } as unknown as TradeAiService
}

function fakeMailer(calls: string[]): Mailer {
  return {
    send: async (mail) => {
      calls.push(mail.to)
      return { messageId: mail.messageId }
    },
    close: () => undefined,
  }
}

describe('海关自动获客流水线', () => {
  it('海关 → 官网 → 邮箱 → 联系人 → 草稿 → 自动发送', async () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    settings.update({
      send: { weekdaysOnly: false, windowStart: '00:00', windowEnd: '23:59', dailyLimit: 30 },
    })
    const calls: string[] = []
    const result = await runCustomsAutomation(
      {
        db,
        settings,
        tradeAi: fakeTradeAi(),
        now: () => new Date(2026, 11, 7, 10, 0, 0, 0),
        mailerFactory: () => fakeMailer(calls),
      },
      {
        hsCode: '29309020',
        months: 12,
        maxBuyers: 5,
        autoSend: true,
        maxSends: 5,
      },
    )

    expect(result.companies).toBe(1)
    expect(result.withDomain).toBe(1)
    expect(result.contactsAdded).toBeGreaterThanOrEqual(2)
    expect(result.draftsCreated).toBe(1)
    expect(result.sent).toBe(1)
    expect(calls).toEqual(['purchasing@iana.org'])

    const company = db
      .prepare("SELECT domain, status FROM companies WHERE name = 'IANA Test Buyer'")
      .get<{ domain: string; status: string }>()
    expect(company).toMatchObject({ domain: 'iana.org', status: 'ready' })
    const contacts = db
      .prepare("SELECT email, priority, match_type FROM contacts WHERE email = 'purchasing@iana.org'")
      .get<{ email: string; priority: number; match_type: string }>()
    expect(contacts).toMatchObject({ priority: 1, match_type: 'exact' })
    const message = db
      .prepare("SELECT status, to_email AS toEmail FROM messages WHERE to_email = 'purchasing@iana.org'")
      .get<{ status: string; toEmail: string }>()
    expect(message?.status).toBe('sent')
  })

  it('没有官网时跳过，不生成草稿', async () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const ai = {
      query: async () => ({
        total: 1,
        rows: [{ merchantId: 'M-2', name: 'No Site Buyer', country: '智利', count: 1, amountUsd: 1, lastDate: '' }],
        warnings: [],
        query: { hsCode: '29309020', dateFrom: '2025-01-01', dateTo: '2026-01-01', limit: 5 },
        source: 'merchant',
      }),
      enterpriseInfo: async () => ({ website: '', email: '', name: '', country: '' }),
      mineEmails: async () => [],
    } as unknown as TradeAiService
    const result = await runCustomsAutomation(
      { db, settings, tradeAi: ai, now: () => new Date(2026, 11, 7, 10, 0, 0, 0) },
      { hsCode: '29309020', months: 12, maxBuyers: 5, autoSend: true, maxSends: 5 },
    )
    expect(result.companies).toBe(0)
    expect(result.draftsCreated).toBe(0)
    expect(db.prepare('SELECT COUNT(*) AS n FROM messages').get<{ n: number }>()?.n).toBe(0)
  })
})
