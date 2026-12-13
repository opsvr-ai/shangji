import type { Database } from '../electron/db'
import { openDb } from '../electron/db'
import { migrate } from '../electron/db/migrations'
import { seedDefaults } from '../electron/db/seed'
import { SettingsService } from '../electron/services/settings'
import type { SecretBox } from '../electron/services/secrets'
import { insertMessage } from '../electron/repos/messages'

export const plainBox: SecretBox = {
  encrypt: (plain) => (plain ? `enc:v1:${Buffer.from(plain, 'utf8').toString('base64')}` : ''),
  decrypt: (payload) =>
    payload.startsWith('enc:v1:') ? Buffer.from(payload.slice(7), 'base64').toString('utf8') : payload,
}

export function createTestDb(): Database {
  const db = openDb(':memory:')
  migrate(db)
  seedDefaults(db)
  return db
}

export function createTestSettings(db: Database): SettingsService {
  const settings = new SettingsService(db, plainBox)
  settings.update({
    sender: {
      name: 'Li Wei',
      title: 'Export Manager',
      company: 'Tianjin Greentag Technology Co., Ltd.',
      address: 'No. 18 Haitai West Road, Tianjin, China',
      phone: '+86 22 8371 6620',
      email: 'li.wei@greentagchem.com',
    },
    smtp: {
      host: 'smtp.exmail.qq.com',
      port: 465,
      security: 'ssl',
      user: 'li.wei@greentagchem.com',
      from: 'li.wei@greentagchem.com',
      fromName: 'Li Wei',
      password: 'secret-pass',
    },
    imap: {
      host: 'imap.exmail.qq.com',
      port: 993,
      security: 'ssl',
      user: 'li.wei@greentagchem.com',
      password: 'secret-pass',
    },
    send: { dailyLimit: 30, domainLimit: 30, intervalSeconds: 10, windowStart: '00:00', windowEnd: '23:59', weekdaysOnly: false },
    inbox: { autoSync: false, syncIntervalMinutes: 5, notify: true },
  })
  return settings
}

export function addCompany(
  db: Database,
  overrides: Partial<{
    code: string
    name: string
    country: string
    nature: string
    domain: string
    productDesc: string
    status: string
  }> = {},
): number {
  const now = new Date().toISOString()
  const result = db
    .prepare(
      `INSERT INTO companies (code, name, country, nature, tier, tickets, amount_usd, last_date, product_desc,
        domain, domain_confidence, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'A', 12, 1000000, '2026-10-01', ?, ?, 'verified', ?, '', ?, ?)`,
    )
    .run(
      overrides.code ?? `B${Math.floor(Math.random() * 10000)}`,
      overrides.name ?? 'Test Mining Co',
      overrides.country ?? '秘鲁',
      overrides.nature ?? '矿山',
      overrides.productDesc ?? 'SIBX 90% PELLET',
      overrides.domain ?? 'testmining.com',
      overrides.status ?? 'ready',
      now,
      now,
    )
  return result.lastInsertRowid
}

export function addContact(
  db: Database,
  companyId: number,
  overrides: Partial<{
    name: string
    title: string
    email: string
    priority: number
    matchType: string
    valid: number
  }> = {},
): number {
  const email = overrides.email ?? `buyer${Math.floor(Math.random() * 10000)}@testmining.com`
  const result = db
    .prepare(
      `INSERT INTO contacts (company_id, name, title, email, email_domain, match_type, priority,
        has_proc_title, mx_ok, mx_host, kind, linkedin, source_file, valid, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 'mx.testmining.com', 'person', '', 'test.xlsx', ?, ?)`,
    )
    .run(
      companyId,
      overrides.name ?? 'Dennis Llangari',
      overrides.title ?? 'Procurement Manager',
      email,
      email.split('@')[1],
      overrides.matchType ?? 'exact',
      overrides.priority ?? 1,
      overrides.valid ?? 1,
      new Date().toISOString(),
    )
  return result.lastInsertRowid
}

export function addMessage(
  db: Database,
  companyId: number,
  contactId: number,
  toEmail: string,
  overrides: Partial<{ subject: string; body: string; status: 'pending' | 'approved'; companyName: string }> = {},
): number {
  return insertMessage(db, {
    companyId,
    contactId,
    templateId: 1,
    segment: 'mining',
    toEmail,
    toName: 'Dennis Llangari',
    toTitle: 'Procurement Manager',
    companyName: overrides.companyName ?? 'Test Mining Co',
    country: '秘鲁',
    subject: overrides.subject ?? 'Xanthate supply — PAX / SIBX 90% pellet for Test Mining Co',
    body:
      overrides.body ??
      'Dear Dennis,\n\nWe manufacture xanthate collectors in Tianjin.\n\nBest regards,\nLi Wei',
    status: overrides.status ?? 'approved',
  })
}
