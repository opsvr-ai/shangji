import { describe, expect, it } from 'vitest'
import { addCompany, addContact, addMessage, createTestDb, createTestSettings } from './helpers'
import { precheckMessages, runSendJob } from '../electron/services/sender'
import type { Mailer } from '../electron/services/mailer'
import { getMessage, todayCounter } from '../electron/repos/messages'
import { insertOptout } from '../electron/repos/inbox'
import { localDateKey } from '../electron/shared/util'

const okMailer = (): Mailer => ({
  send: async (mail) => ({ messageId: mail.messageId }),
  close: () => undefined,
})

const failAuthMailer = (): Mailer => ({
  send: async () => {
    const error = new Error('Invalid login: 535 Authentication failed') as Error & {
      code: string
      responseCode: number
    }
    error.code = 'EAUTH'
    error.responseCode = 535
    throw error
  },
  close: () => undefined,
})

function setup() {
  const db = createTestDb()
  const settings = createTestSettings(db)
  const companyId = addCompany(db, { code: 'B001', name: 'Test Mining Co', domain: 'testmining.com' })
  const contactId = addContact(db, companyId, { email: 'dennis@testmining.com', priority: 1 })
  const messageId = addMessage(db, companyId, contactId, 'dennis@testmining.com')
  return { db, settings, companyId, contactId, messageId }
}

function send(
  args: ReturnType<typeof setup>,
  ids: number[],
  extra: Partial<Parameters<typeof runSendJob>[0]> = {},
) {
  return runSendJob({
    db: args.db,
    settings: args.settings,
    ids,
    jobId: `job-${Math.random().toString(36).slice(2)}`,
    mailerFactory: okMailer,
    sleep: async () => undefined,
    random: () => 0.5,
    ...extra,
  })
}

describe('发送执行', () => {
  it('成功一封：状态、Message-ID、日志、计数、联系人时间都落库', async () => {
    const args = setup()
    const summary = await send(args, [args.messageId])
    expect(summary.sent).toBe(1)
    expect(summary.failed).toBe(0)

    const row = getMessage(args.db, args.messageId)
    expect(row?.status).toBe('sent')
    expect(row?.messageId).toMatch(/^<.+@greentagchem\.com>$/)
    expect(row?.sentAt).toBeTruthy()

    const log = args.db
      .prepare('SELECT status, message_id, domain FROM send_log WHERE to_email = ?')
      .get<{ status: string; message_id: string; domain: string }>('dennis@testmining.com')
    expect(log?.status).toBe('sent')
    expect(log?.domain).toBe('testmining.com')
    expect(log?.message_id).toBe(row?.messageId)

    expect(todayCounter(args.db, localDateKey()).sent).toBe(1)
    const contact = args.db
      .prepare('SELECT last_contacted_at FROM contacts WHERE id = ?')
      .get<{ last_contacted_at: string | null }>(args.contactId)
    expect(contact?.last_contacted_at).toBeTruthy()
  })

  it('同邮箱第二封被拦下，不会重复发', async () => {
    const args = setup()
    await send(args, [args.messageId])
    const second = addMessage(args.db, args.companyId, args.contactId, 'dennis@testmining.com')
    const summary = await send(args, [second])
    expect(summary.sent).toBe(0)
    expect(summary.blocked).toBe(1)
    expect(getMessage(args.db, second)?.status).toBe('approved')
    const blockedLog = args.db
      .prepare("SELECT error_code FROM send_log WHERE status = 'blocked' ORDER BY id DESC LIMIT 1")
      .get<{ error_code: string }>()
    expect(blockedLog?.error_code).toBe('DUPLICATE_SEND')
  })

  it('达到单日上限后停止，不越过 30 封红线', async () => {
    const args = setup()
    args.settings.update({ send: { dailyLimit: 1 } })
    const company2 = addCompany(args.db, { code: 'B002', domain: 'second.example.com' })
    const contact2 = addContact(args.db, company2, { email: 'buyer@second.example.com' })
    const message2 = addMessage(args.db, company2, contact2, 'buyer@second.example.com')

    const summary = await send(args, [args.messageId, message2])
    expect(summary.sent).toBe(1)
    expect(summary.blocked).toBe(1)
    expect(todayCounter(args.db, localDateKey()).sent).toBe(1)
  })

  it('退订邮箱发不出去', async () => {
    const args = setup()
    insertOptout(args.db, 'dennis@testmining.com', '人工退订', 'test')
    const summary = await send(args, [args.messageId])
    expect(summary.sent).toBe(0)
    expect(summary.blocked).toBe(1)
    expect(getMessage(args.db, args.messageId)?.status).toBe('approved')
  })

  it('TODO_ 未填发不出去', async () => {
    const args = setup()
    const bad = addMessage(args.db, args.companyId, args.contactId, 'dennis@testmining.com', {
      body: 'Dear Dennis,\n\nTODO_电话\n',
    })
    const summary = await send(args, [bad])
    expect(summary.sent).toBe(0)
    expect(summary.blocked).toBe(1)
    const log = args.db
      .prepare("SELECT error_code FROM send_log WHERE status = 'blocked' ORDER BY id DESC LIMIT 1")
      .get<{ error_code: string }>()
    expect(log?.error_code).toBe('TODO_PLACEHOLDER')
  })

  it('异域名发不出去', async () => {
    const args = setup()
    const company = addCompany(args.db, { code: 'B003', domain: 'testmining.com' })
    const contact = addContact(args.db, company, { email: 'someone@gmail.com' })
    const message = addMessage(args.db, company, contact, 'someone@gmail.com')
    const summary = await send(args, [message])
    expect(summary.sent).toBe(0)
    expect(summary.blocked).toBe(1)
    const log = args.db
      .prepare("SELECT error_code FROM send_log WHERE status = 'blocked' ORDER BY id DESC LIMIT 1")
      .get<{ error_code: string }>()
    expect(log?.error_code).toBe('CROSS_DOMAIN')
  })

  it('SMTP 认证失败：状态 failed + 可读错误码', async () => {
    const args = setup()
    const summary = await send(args, [args.messageId], { mailerFactory: failAuthMailer })
    expect(summary.failed).toBe(1)
    const row = getMessage(args.db, args.messageId)
    expect(row?.status).toBe('failed')
    expect(row?.errorCode).toBe('smtp:auth')
    expect(todayCounter(args.db, localDateKey()).failed).toBe(1)
  })

  it('SMTP 未配置时一封都不发', async () => {
    const args = setup()
    args.settings.update({ smtp: { clearPassword: true } })
    const summary = await send(args, [args.messageId])
    expect(summary.sent).toBe(0)
    expect(summary.message).toContain('SMTP 未配置完整')
  })

  it('预检：干净的一封可发；非时段只警告', async () => {
    const args = setup()
    const clean = precheckMessages(args.db, args.settings, [args.messageId])
    expect(clean.summary.sendable).toBe(1)
    expect(clean.items[0].warnings).toHaveLength(0)

    args.settings.update({ send: { windowStart: '09:00', windowEnd: '17:30', weekdaysOnly: true } })
    const late = precheckMessages(args.db, args.settings, [args.messageId], new Date('2026-12-07T20:00:00+08:00'))
    expect(late.summary.sendable).toBe(1)
    expect(late.items[0].warnings.map((item) => item.code)).toContain('OUTSIDE_WINDOW')
  })
})
