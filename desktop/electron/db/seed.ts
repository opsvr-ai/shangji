import type { Database } from './index'

export { DEFAULT_TEMPLATES } from '../shared/defaultTemplates'
import { DEFAULT_TEMPLATES } from '../shared/defaultTemplates'
import { DEFAULT_CUSTOMS_CONFIG } from '../shared/scheduleSpec'

export const DEFAULT_SCHEDULES = [
  {
    kind: 'send',
    name: '工作日自动发信',
    spec: JSON.stringify({ freq: 'weekdays', times: ['10:00', '14:00'], weekday: 1, intervalMinutes: 120 }),
    enabled: 0,
    grace: 60,
  },
  {
    kind: 'report',
    name: '每日日报',
    spec: JSON.stringify({ freq: 'daily', times: ['18:30'], weekday: 1, intervalMinutes: 60 }),
    enabled: 0,
    grace: 600,
  },
  {
    kind: 'customs',
    name: '海关自动获客',
    spec: JSON.stringify({
      freq: 'weekdays',
      times: ['09:30'],
      weekday: 1,
      intervalMinutes: 120,
      customs: { ...DEFAULT_CUSTOMS_CONFIG },
    }),
    enabled: 0,
    grace: 600,
  },
] as const

export const DEFAULT_SETTINGS: Record<string, string> = {  'sender.name': '',
  'sender.title': '',
  'sender.company': '',
  'sender.address': '',
  'sender.phone': '',
  'sender.email': '',
  'smtp.host': '',
  'smtp.port': '465',
  'smtp.security': 'ssl',
  'smtp.user': '',
  'smtp.from': '',
  'smtp.fromName': '',
  'imap.host': '',
  'imap.port': '993',
  'imap.security': 'ssl',
  'imap.user': '',
  'send.dailyLimit': '30',
  'send.domainLimit': '30',
  'send.intervalSeconds': '120',
  'send.windowStart': '09:00',
  'send.windowEnd': '17:30',
  'send.weekdaysOnly': 'true',
  'automation.tier': 'balanced',
  'inbox.autoSync': 'true',
  'inbox.syncIntervalMinutes': '5',
  'inbox.notify': 'true',
  'inbox.lastUid': '0',
  'inbox.lastSyncAt': '',
  'ui.theme': 'light',
  'app.autoStart': 'false',
  'migration.done': 'false',
  'migration.lastRun': '',
  'migration.sourceDir': '',
}

export function seedDefaults(db: Database): void {
  const now = new Date().toISOString()
  const insertSetting = db.prepare(
    'INSERT INTO settings (key, value, is_secret, updated_at) VALUES (?, ?, 0, ?) ON CONFLICT(key) DO NOTHING',
  )
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, value, now)
  }

  const findTemplate = db.prepare('SELECT id FROM templates WHERE segment = ?')
  const insertTemplate = db.prepare(
    `INSERT INTO templates (name, segment, subject, body, enabled, is_active, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, 1, 1, ?, ?)`,
  )
  for (const tpl of DEFAULT_TEMPLATES) {
    if (!findTemplate.get(tpl.segment)) {
      insertTemplate.run(tpl.name, tpl.segment, tpl.subject, tpl.body, now, now)
    }
  }

  const insertSchedule = db.prepare(
    `INSERT INTO schedules (kind, name, spec, enabled, misfire_grace_seconds, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(kind) DO NOTHING`,
  )
  for (const schedule of DEFAULT_SCHEDULES) {
    insertSchedule.run(schedule.kind, schedule.name, schedule.spec, schedule.enabled, schedule.grace, now, now)
  }
}
