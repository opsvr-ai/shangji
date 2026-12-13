import { describe, expect, it } from 'vitest'
import { dashboardDrill, dashboardStats } from '../electron/services/dashboard'
import { addCompany, addContact, addMessage, createTestDb, createTestSettings } from './helpers'
import { insertInbound } from '../electron/repos/inbox'

function isoDaysAgo(days: number, hour = 10): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}

function addSentLog(db: ReturnType<typeof createTestDb>, messageId: number, email: string, domain: string, at: string, status = 'sent'): void {
  db.prepare(
    `INSERT INTO send_log (message_row_id, to_email, domain, status, error_code, error, duration_ms, message_id, created_at)
     VALUES (?, ?, ?, ?, ?, '', 0, '', ?)`,
  ).run(messageId, email, domain, status, status === 'failed' ? 'smtp:auth' : '', at)
}

describe('仪表盘聚合与下钻', () => {
  it('按国家/性质、发送状态、退信率与 30 天趋势', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const today = isoDaysAgo(0)
    const fiveDaysAgo = isoDaysAgo(5)

    const peruMine = addCompany(db, { code: 'B701', name: 'Peru Mine', country: '秘鲁', nature: '矿山', domain: 'peru-mine.example' })
    const peruDealer = addCompany(db, { code: 'B702', name: 'Peru Dealer', country: '秘鲁', nature: '经销商', domain: 'peru-dealer.example' })
    const ghanaMine = addCompany(db, { code: 'B703', name: 'Ghana Mine', country: '加纳', nature: '矿山', domain: 'ghana-mine.example' })

    const c1 = addContact(db, peruMine, { email: 'a@peru-mine.example' })
    addContact(db, peruDealer, { email: 'b@peru-dealer.example' })
    addContact(db, ghanaMine, { email: 'c@ghana-mine.example' })

    const m1 = addMessage(db, peruMine, c1, 'a@peru-mine.example')
    const m2 = addMessage(db, peruDealer, c1, 'b@peru-dealer.example')
    const m3 = addMessage(db, ghanaMine, c1, 'c@ghana-mine.example')
    db.prepare("UPDATE messages SET status = 'sent', sent_at = ? WHERE id IN (?, ?)").run(today, m1, m2)
    db.prepare("UPDATE messages SET status = 'failed', error_code = 'smtp:auth', error = 'auth failed' WHERE id = ?").run(m3)

    addSentLog(db, m1, 'a@peru-mine.example', 'peru-mine.example', today)
    addSentLog(db, m2, 'b@peru-dealer.example', 'peru-dealer.example', fiveDaysAgo)
    addSentLog(db, m1, 'a@peru-mine.example', 'peru-mine.example', today)
    addSentLog(db, m3, 'c@ghana-mine.example', 'ghana-mine.example', today, 'failed')

    insertInbound(db, {
      remoteUid: '1',
      messageId: '<reply-1@test>',
      fromEmail: 'a@peru-mine.example',
      fromName: 'A',
      subject: 'Re: quote',
      snippet: 'interested',
      body: 'interested',
      category: 'reply',
      receivedAt: today,
      contactId: c1,
      companyId: peruMine,
      replyToMessageRowId: m1,
    })
    insertInbound(db, {
      remoteUid: '2',
      messageId: '<bounce-1@test>',
      fromEmail: 'mailer-daemon@test',
      fromName: 'Mailer',
      subject: 'Undelivered Mail',
      snippet: 'user unknown',
      body: 'user unknown',
      category: 'bounce',
      receivedAt: today,
      contactId: null,
      companyId: peruDealer,
      replyToMessageRowId: m2,
    })

    const stats = dashboardStats(db, settings)
    const peru = stats.countries.find((row) => row.key === '秘鲁')!
    expect(peru.companies).toBe(2)
    expect(peru.contacts).toBe(2)
    expect(peru.sent).toBe(2)
    expect(peru.replies).toBe(1)
    expect(peru.bounces).toBe(1)
    expect(peru.replyRate).toBe(50)
    expect(peru.bounceRate).toBe(50)

    const ghana = stats.countries.find((row) => row.key === '加纳')!
    expect(ghana.sent).toBe(0)
    expect(ghana.bounceRate).toBe(0)

    const mining = stats.natures.find((row) => row.key === '矿山')!
    expect(mining.companies).toBe(2)
    expect(mining.sent).toBe(1)

    expect(stats.sendStatus.sent).toBe(2)
    expect(stats.sendStatus.failed).toBe(1)
    expect(stats.failures).toEqual([{ code: 'smtp:auth', count: 1 }])

    expect(stats.health.sent30).toBe(3)
    expect(stats.health.replies30).toBe(1)
    expect(stats.health.bounces30).toBe(1)
    expect(stats.health.failed30).toBe(1)
    expect(stats.health.replyRate).toBe(33.3)
    expect(stats.health.bounceRate).toBe(33.3)

    expect(stats.trend).toHaveLength(30)
    expect(stats.trend.reduce((sum, point) => sum + point.sent, 0)).toBe(3)
    expect(stats.trend[stats.trend.length - 1].sent).toBe(2)

    const drill = dashboardDrill(db, 'country', '秘鲁')
    expect(drill.totals.companies).toBe(2)
    expect(drill.totals.sent).toBe(2)
    expect(drill.companies).toHaveLength(2)
    expect(drill.messages).toHaveLength(2)
    expect(drill.companies[0].sent).toBe(1)
  })
})
