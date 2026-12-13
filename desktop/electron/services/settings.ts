import type { Database } from '../db'
import type {
  AutomationTier,
  CustomsAccountSettings,
  ImapAccountSettings,
  InboxSettings,
  MailAccountSettings,
  SendSettings,
  SenderSettings,
  SettingsPatch,
  SettingsPayload,
} from '../shared/types'
import { DEFAULT_SEND } from '../shared/constants'
import { clampInt, toBool } from '../shared/util'
import type { PolicySender } from './policy'
import type { SecretBox } from './secrets'

const SECRET_KEYS = new Set(['smtp.password', 'imap.password', 'customs.password'])

export class SettingsService {
  constructor(
    private readonly db: Database,
    private readonly box: SecretBox,
  ) {}

  get(key: string, fallback = ''): string {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get<{ value: string }>(key)
    return row?.value ?? fallback
  }

  getInt(key: string, fallback: number): number {
    const value = Number(this.get(key, String(fallback)))
    return Number.isFinite(value) ? value : fallback
  }

  getBool(key: string, fallback: boolean): boolean {
    const value = this.get(key, fallback ? 'true' : 'false')
    return toBool(value)
  }

  set(key: string, value: string | number | boolean, secret = false): void {
    const text = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value)
    this.db
      .prepare(
        `INSERT INTO settings (key, value, is_secret, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_secret = excluded.is_secret,
           updated_at = excluded.updated_at`,
      )
      .run(key, text, secret ? 1 : 0, new Date().toISOString())
  }

  delete(key: string): void {
    this.db.prepare('DELETE FROM settings WHERE key = ?').run(key)
  }

  hasSecret(key: string): boolean {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get<{ value: string }>(key)
    return Boolean(row?.value)
  }

  readSecret(key: string): string {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get<{ value: string }>(key)
    return row?.value ? this.box.decrypt(row.value) : ''
  }

  writeSecret(key: string, plain: string): void {
    if (!plain) {
      this.delete(key)
      return
    }
    this.set(key, this.box.encrypt(plain), true)
  }

  sender(): SenderSettings {
    return {
      name: this.get('sender.name'),
      title: this.get('sender.title'),
      company: this.get('sender.company'),
      address: this.get('sender.address'),
      phone: this.get('sender.phone'),
      email: this.get('sender.email'),
    }
  }

  senderForPolicy(): PolicySender {
    return this.sender()
  }

  smtp(): MailAccountSettings & { passwordConfigured: boolean } {
    return {
      host: this.get('smtp.host'),
      port: this.getInt('smtp.port', 465),
      security: this.get('smtp.security', 'ssl') === 'starttls' ? 'starttls' : 'ssl',
      user: this.get('smtp.user'),
      from: this.get('smtp.from'),
      fromName: this.get('smtp.fromName'),
      passwordConfigured: this.hasSecret('smtp.password'),
    }
  }

  imap(): ImapAccountSettings & { passwordConfigured: boolean } {
    return {
      host: this.get('imap.host'),
      port: this.getInt('imap.port', 993),
      security: this.get('imap.security', 'ssl') === 'starttls' ? 'starttls' : 'ssl',
      user: this.get('imap.user'),
      passwordConfigured: this.hasSecret('imap.password'),
    }
  }

  /** 易查云账号（密码只返回是否已配置，明文只在主进程里取）。 */
  customs(): CustomsAccountSettings {
    return {
      user: this.get('customs.user'),
      passwordConfigured: this.hasSecret('customs.password'),
      autoLogin: this.getBool('customs.autoLogin', true),
    }
  }

  customsCredentials(): { user: string; password: string; autoLogin: boolean } {
    return {
      user: this.get('customs.user'),
      password: this.readSecret('customs.password'),
      autoLogin: this.getBool('customs.autoLogin', true),
    }
  }

  smtpCredentials(): { host: string; port: number; security: 'ssl' | 'starttls'; user: string; password: string; from: string; fromName: string } {
    const smtp = this.smtp()
    return {
      host: smtp.host,
      port: smtp.port,
      security: smtp.security,
      user: smtp.user,
      password: this.readSecret('smtp.password'),
      from: smtp.from || smtp.user,
      fromName: smtp.fromName,
    }
  }

  imapCredentials(): { host: string; port: number; security: 'ssl' | 'starttls'; user: string; password: string } {
    const imap = this.imap()
    return {
      host: imap.host,
      port: imap.port,
      security: imap.security,
      user: imap.user,
      password: this.readSecret('imap.password'),
    }
  }

  send(): SendSettings {
    return {
      dailyLimit: clampInt(this.getInt('send.dailyLimit', DEFAULT_SEND.dailyLimit), 1, 500, DEFAULT_SEND.dailyLimit),
      domainLimit: clampInt(
        this.getInt('send.domainLimit', DEFAULT_SEND.domainLimit),
        1,
        500,
        DEFAULT_SEND.domainLimit,
      ),
      intervalSeconds: clampInt(
        this.getInt('send.intervalSeconds', DEFAULT_SEND.intervalSeconds),
        10,
        3600,
        DEFAULT_SEND.intervalSeconds,
      ),
      windowStart: this.get('send.windowStart', DEFAULT_SEND.windowStart),
      windowEnd: this.get('send.windowEnd', DEFAULT_SEND.windowEnd),
      weekdaysOnly: this.getBool('send.weekdaysOnly', DEFAULT_SEND.weekdaysOnly),
    }
  }

  inbox(): InboxSettings {
    return {
      autoSync: this.getBool('inbox.autoSync', true),
      syncIntervalMinutes: clampInt(this.getInt('inbox.syncIntervalMinutes', 5), 1, 120, 5),
      notify: this.getBool('inbox.notify', true),
    }
  }

  tier(): AutomationTier {
    const value = this.get('automation.tier', 'balanced')
    return value === 'conservative' || value === 'aggressive' ? value : 'balanced'
  }

  readAll(): SettingsPayload {
    const sourceDir = this.get('migration.sourceDir')
    return {
      sender: this.sender(),
      smtp: this.smtp(),
      imap: this.imap(),
      customs: this.customs(),
      send: this.send(),
      automation: { tier: this.tier() },
      inbox: this.inbox(),
      ui: { theme: this.get('ui.theme', 'light') === 'dark' ? 'dark' : 'light' },
      migration: {
        done: this.getBool('migration.done', false),
        lastRun: this.get('migration.lastRun'),
        sourceDir,
      },
    }
  }

  update(patch: SettingsPatch): SettingsPayload {
    if (patch.sender) {
      for (const [key, value] of Object.entries(patch.sender)) {
        if (value === undefined) continue
        this.set(`sender.${key}`, String(value))
      }
    }
    if (patch.smtp) {
      const { password, clearPassword, ...rest } = patch.smtp
      for (const [key, value] of Object.entries(rest)) {
        if (value === undefined) continue
        this.set(`smtp.${key}`, String(value))
      }
      if (clearPassword) this.delete('smtp.password')
      else if (password !== undefined && password !== '') this.writeSecret('smtp.password', password)
    }
    if (patch.imap) {
      const { password, clearPassword, ...rest } = patch.imap
      for (const [key, value] of Object.entries(rest)) {
        if (value === undefined) continue
        this.set(`imap.${key}`, String(value))
      }
      if (clearPassword) this.delete('imap.password')
      else if (password !== undefined && password !== '') this.writeSecret('imap.password', password)
    }
    if (patch.customs) {
      const { password, clearPassword, autoLogin, user } = patch.customs
      if (user !== undefined) this.set('customs.user', String(user).trim())
      if (autoLogin !== undefined) this.set('customs.autoLogin', Boolean(autoLogin))
      if (clearPassword) this.delete('customs.password')
      else if (password !== undefined && password !== '') this.writeSecret('customs.password', password)
    }
    if (patch.send) {
      const send = patch.send
      if (send.dailyLimit !== undefined) {
        this.set('send.dailyLimit', clampInt(send.dailyLimit, 1, 500, DEFAULT_SEND.dailyLimit))
      }
      if (send.domainLimit !== undefined) {
        this.set('send.domainLimit', clampInt(send.domainLimit, 1, 500, DEFAULT_SEND.domainLimit))
      }
      if (send.intervalSeconds !== undefined) {
        this.set('send.intervalSeconds', clampInt(send.intervalSeconds, 10, 3600, DEFAULT_SEND.intervalSeconds))
      }
      if (send.windowStart && /^\d{2}:\d{2}$/.test(send.windowStart)) this.set('send.windowStart', send.windowStart)
      if (send.windowEnd && /^\d{2}:\d{2}$/.test(send.windowEnd)) this.set('send.windowEnd', send.windowEnd)
      if (send.weekdaysOnly !== undefined) this.set('send.weekdaysOnly', send.weekdaysOnly)
    }
    if (patch.automation?.tier) {
      const tier = patch.automation.tier
      if (tier === 'conservative' || tier === 'balanced' || tier === 'aggressive') {
        this.set('automation.tier', tier)
      }
    }
    if (patch.inbox) {
      if (patch.inbox.autoSync !== undefined) this.set('inbox.autoSync', patch.inbox.autoSync)
      if (patch.inbox.notify !== undefined) this.set('inbox.notify', patch.inbox.notify)
      if (patch.inbox.syncIntervalMinutes !== undefined) {
        this.set('inbox.syncIntervalMinutes', clampInt(patch.inbox.syncIntervalMinutes, 1, 120, 5))
      }
    }
    if (patch.ui?.theme) {
      this.set('ui.theme', patch.ui.theme === 'dark' ? 'dark' : 'light')
    }
    if (patch.migration?.sourceDir !== undefined) {
      this.set('migration.sourceDir', patch.migration.sourceDir)
    }
    return this.readAll()
  }

  removeSecretIfOrphan(): void {
    for (const key of SECRET_KEYS) {
      if (!this.hasSecret(key)) this.delete(key)
    }
  }
}
