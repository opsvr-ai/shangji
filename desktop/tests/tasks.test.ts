import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createTaskHandlers } from '../electron/services/tasks'
import type { ScheduleRow } from '../electron/shared/types'
import type { Mailer } from '../electron/services/mailer'
import { addCompany, addContact, addMessage, createTestDb, createTestSettings } from './helpers'
import { getMessage } from '../electron/repos/messages'

const at = (hour: number, minute = 0) => new Date(2026, 11, 7, hour, minute, 0, 0)

function scheduleRow(kind: 'send' | 'report'): ScheduleRow {
  return {
    id: kind === 'send' ? 1 : 2,
    kind,
    name: kind === 'send' ? '工作日自动发信' : '每日日报',
    spec: { freq: 'daily', times: ['10:00'], weekday: 1, intervalMinutes: 60 },
    enabled: true,
    misfireGraceSeconds: 60,
    lastRun: null,
    nextRun: null,
    lastStatus: '',
    lastDetail: '',
    failCount: 0,
    updatedAt: new Date().toISOString(),
  }
}

const okMailer = (): Mailer => ({
  send: async (mail) => ({ messageId: mail.messageId }),
  close: () => undefined,
})

describe('定时任务处理器', () => {
  it('不在发送时段 → 跳过，不发信', async () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    settings.update({ send: { windowStart: '09:00', windowEnd: '17:30', weekdaysOnly: true } })
    const handlers = createTaskHandlers({
      db,
      settings,
      dataDir: process.cwd(),
      emit: () => undefined,
      notify: () => undefined,
      now: () => at(20),
    })
    const result = await handlers.send(scheduleRow('send'))
    expect(result.status).toBe('skipped')
    expect(result.detail).toContain('不在发送时段')
  })

  it('SMTP 没配 → 跳过', async () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    settings.update({ smtp: { clearPassword: true }, send: { weekdaysOnly: false } })
    const handlers = createTaskHandlers({
      db,
      settings,
      dataDir: process.cwd(),
      emit: () => undefined,
      notify: () => undefined,
      now: () => at(10),
    })
    const result = await handlers.send(scheduleRow('send'))
    expect(result.status).toBe('skipped')
    expect(result.detail).toContain('SMTP 未配置')
  })

  it('只发已通过的消息，并计入额度', async () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    settings.update({ send: { weekdaysOnly: false, dailyLimit: 30, windowStart: '00:00', windowEnd: '23:59' } })
    const company = addCompany(db, { code: 'B601', domain: 'sched.example.com' })
    const contact = addContact(db, company, { email: 'buyer@sched.example.com' })
    const approved = addMessage(db, company, contact, 'buyer@sched.example.com')
    const pending = addMessage(db, company, contact, 'buyer@sched.example.com', { status: 'pending' })

    const handlers = createTaskHandlers({
      db,
      settings,
      dataDir: process.cwd(),
      emit: () => undefined,
      notify: () => undefined,
      mailerFactory: okMailer,
      now: () => at(10),
    })
    const result = await handlers.send(scheduleRow('send'))
    expect(result.status).toBe('success')
    expect(getMessage(db, approved)?.status).toBe('sent')
    expect(getMessage(db, pending)?.status).toBe('pending')
    expect(db.prepare('SELECT COUNT(*) AS n FROM send_counters').get<{ n: number }>()?.n).toBe(1)
  })

  it('日报写文件并通知', async () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.task-test-'))
    const notes: string[] = []
    try {
      const handlers = createTaskHandlers({
        db,
        settings,
        dataDir: dir,
        emit: () => undefined,
        notify: (title) => notes.push(title),
        now: () => at(18, 30),
      })
      const result = await handlers.report(scheduleRow('report'))
      expect(result.status).toBe('success')
      const files = fs.readdirSync(path.join(dir, 'reports'))
      expect(files).toHaveLength(1)
      expect(files[0]).toMatch(/^report-\d{4}-\d{2}-\d{2}\.md$/)
      const content = fs.readFileSync(path.join(dir, 'reports', files[0]), 'utf8')
      expect(content).toContain('商机日报')
      expect(notes[0]).toContain('日报')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
