import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, beforeAll } from 'vitest'
import { createTestDb, plainBox } from './helpers'
import { SettingsService } from '../electron/services/settings'
import { importLeadsCsv } from '../electron/services/csvImport'
import { currentVersion, migrate } from '../electron/db/migrations'
import { readCsvFile } from '../electron/services/csv'

const leadsDir = path.resolve(process.cwd(), '..', 'leads')
const hasLeads = fs.existsSync(path.join(leadsDir, 'buyers.csv'))

describe('数据库建模', () => {
  it('初始化：建表 + 默认设置 + 三套模板', () => {
    const db = createTestDb()
    expect(migrate(db)).toBe(0)
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>()
      .map((row) => row.name)
    expect(tables).toEqual(
      expect.arrayContaining([
        'companies',
        'contacts',
        'templates',
        'messages',
        'send_log',
        'send_counters',
        'inbound',
        'optouts',
        'settings',
        'schedules',
        'job_runs',
        'customs_runs',
      ]),
    )
    expect(currentVersion(db)).toBe(4)
    expect(db.prepare('SELECT COUNT(*) AS n FROM templates').get<{ n: number }>()?.n).toBe(3)
    expect(db.prepare('SELECT COUNT(*) AS n FROM templates WHERE is_active = 1').get<{ n: number }>()?.n).toBe(3)
    expect(db.prepare('SELECT COUNT(*) AS n FROM schedules').get<{ n: number }>()?.n).toBe(3)
    expect(db.prepare('SELECT COUNT(*) AS n FROM schedules WHERE enabled = 0').get<{ n: number }>()?.n).toBe(3)
    expect(db.prepare("SELECT value FROM settings WHERE key = 'send.dailyLimit'").get<{ value: string }>()?.value).toBe('30')
  })
})

describe.skipIf(!hasLeads)('真实 leads CSV 迁移', () => {
  let db = createTestDb()
  let settings = new SettingsService(db, plainBox)

  beforeAll(() => {
    db = createTestDb()
    settings = new SettingsService(db, plainBox)
  })

  it('导入 55 家买家、priority 1/2 联系人与草稿', () => {
    const report = importLeadsCsv(db, settings, leadsDir, false)
    expect(report.ok).toBe(true)
    expect(report.companies.inserted).toBe(55)
    expect(report.companies.skipped).toBe(0)

    const companies = db.prepare('SELECT COUNT(*) AS n FROM companies').get<{ n: number }>()?.n
    expect(companies).toBe(55)

    // 只有 priority 1/2 且本域名（match=exact）的联系人进库，其余是噪声
    const contactCsv = readCsvFile(path.join(leadsDir, 'emails_validated.csv'))
    const expectedContacts = new Set(
      (contactCsv?.rows || [])
        .filter((row) => row.match === 'exact' && (row.priority === '1' || row.priority === '2'))
        .map((row) => row.email.toLowerCase()),
    ).size
    expect(report.contacts.inserted).toBe(expectedContacts)
    expect(report.contacts.inserted + report.contacts.skipped).toBe(contactCsv?.rows.length)
    const contacts = db
      .prepare("SELECT COUNT(*) AS n FROM contacts WHERE priority IN (1, 2) AND match_type = 'exact'")
      .get<{ n: number }>()?.n
    expect(contacts).toBe(report.contacts.inserted)

    const draftCsv = readCsvFile(path.join(leadsDir, 'drafts.csv'))
    const expectedMessages = new Set((draftCsv?.rows || []).map((row) => row.to_email.toLowerCase())).size
    expect(report.messages.inserted).toBe(expectedMessages)
    const pending = db.prepare("SELECT COUNT(*) AS n FROM messages WHERE status = 'pending'").get<{ n: number }>()?.n
    expect(pending).toBe(report.messages.inserted)

    // 草稿按 to_email 去重
    const dup = db
      .prepare('SELECT COUNT(*) AS n FROM (SELECT to_email FROM messages GROUP BY to_email HAVING COUNT(*) > 1)')
      .get<{ n: number }>()?.n
    expect(dup).toBe(0)

    expect(settings.getBool('migration.done', false)).toBe(true)
    expect(settings.get('migration.sourceDir')).toBe(leadsDir)
    // sender.json 里全是 TODO_ 占位，不应写进设置
    expect(settings.get('sender.name')).toBe('')
  })

  it('重复迁移幂等：家数不翻倍、草稿不重复', () => {
    const before = {
      companies: db.prepare('SELECT COUNT(*) AS n FROM companies').get<{ n: number }>()?.n,
      messages: db.prepare('SELECT COUNT(*) AS n FROM messages').get<{ n: number }>()?.n,
      contacts: db.prepare('SELECT COUNT(*) AS n FROM contacts').get<{ n: number }>()?.n,
    }
    const report = importLeadsCsv(db, settings, leadsDir, true)
    expect(report.ok).toBe(true)
    expect(report.companies.updated).toBe(0)
    expect(report.companies.skipped).toBe(55)
    expect(report.contacts.inserted).toBe(0)
    expect(report.messages.inserted).toBe(0)
    expect(db.prepare('SELECT COUNT(*) AS n FROM companies').get<{ n: number }>()?.n).toBe(before.companies)
    expect(db.prepare('SELECT COUNT(*) AS n FROM messages').get<{ n: number }>()?.n).toBe(before.messages)
    expect(db.prepare('SELECT COUNT(*) AS n FROM contacts').get<{ n: number }>()?.n).toBe(before.contacts)
  })

  it('缺目录时给出可读错误而不是抛异常', () => {
    const report = importLeadsCsv(db, settings, 'Z:\\not-exists\\leads', false)
    expect(report.ok).toBe(false)
    expect(report.warnings[0]).toContain('目录不存在')
  })
})
