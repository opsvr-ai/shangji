import { dialog, ipcMain, nativeTheme, type IpcMainInvokeEvent } from 'electron'
import { randomUUID } from 'node:crypto'
import type { Database } from './db'
import type {
  AppInfo,
  ConnectionTestResult,
  ContactCreateInput,
  ContactPatch,
  CustomsAuthStatus,
  SyncNewItem,
  SettingsPatch,
  TemplateCreateInput,
} from './shared/types'
import { APP_ID, EMAIL_RE, SEGMENT_LABEL } from './shared/constants'
import { domainOf, localDateKey, normalizeEmail } from './shared/util'
import { logger } from './logger'
import { SettingsService } from './services/settings'
import { InboxScheduler } from './services/scheduler'
import type { JobRunner } from './services/jobRunner'
import type { SyncState } from './shared/types'
import { listSchedules, listJobRuns, updateSchedule } from './repos/schedules'
import { missingSenderFields } from './services/policy'
import { applyPipeline, pipelineBlockers } from './services/pipeline'
import { precheckMessages, runSendJob, cancelSend } from './services/sender'
import { generateDrafts } from './services/generation'
import { rerenderMessages } from './services/rerender'
import { validateTemplate, previewTemplate } from './services/templateService'
import { importLeadsCsv } from './services/csvImport'
import { scanLeads } from './services/leadsScan'
import { checkLeadsEnvironment } from './services/leadsDoctor'
import { findCompanyEmails } from './services/emailFinder'
import { addContact, addContacts, updateContact } from './services/contacts'
import { TradeAiService } from './services/tradeai'
import { importCustomsBuyers, listCustomsRuns } from './services/customsImport'
import { dashboardDrill, dashboardStats } from './services/dashboard'
import { testImapConnection } from './services/imap'
import { createSmtpMailer, verifySmtp, type SmtpConfig } from './services/mailer'
import { activateTemplate, createTemplate, getTemplate, listTemplates, updateTemplate } from './repos/templates'
import {
  getMessage,
  listMessages,
  messageCounts,
  todayCounter,
  updateMessageContent,
  approveMessage,
  skipMessage,
} from './repos/messages'
import {
  getInbound,
  inboxCounts,
  insertOptout,
  listInbound,
  markAllInboundRead,
  markInboundRead,
  setContactValid,
  unreadCount,
} from './repos/inbox'
import { createCompany } from './repos/companyCreate'
import {
  companyFacets,
  excludeCompany,
  getCompany,
  listCompanies,
  listContacts,
  updateCompany,
} from './repos/companies'


export interface IpcContext {
  db: Database
  settings: SettingsService
  scheduler: InboxScheduler
  jobRunner: JobRunner
  autoStartEffective: boolean
  setAutoStart: (enabled: boolean) => void
  getSyncState: () => SyncState
  tradeAi: TradeAiService
  appVersion: string
  dataDir: string
  dbPath: string
  logsDir: string
  emit: (channel: string, payload: unknown) => void
  isTrustedSender: (id: number) => boolean
  notify: (items: SyncNewItem[]) => void
  refreshTray: () => void
  openDataDir: () => void
  applyTheme: (theme: 'light' | 'dark') => void
}

let activeSendJob: string | null = null

function fail(error: unknown): never {
  throw error instanceof Error ? error : new Error(String(error))
}

function cleanPort(value: unknown, fallback: number): number {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 && num < 65536 ? Math.round(num) : fallback
}

function cleanSecurity(value: unknown): 'ssl' | 'starttls' {
  return value === 'starttls' ? 'starttls' : 'ssl'
}

function sanitizePatch(input: Record<string, unknown>): SettingsPatch {
  const patch: SettingsPatch = {}
  if (input.sender && typeof input.sender === 'object') {
    const sender = input.sender as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const key of ['name', 'title', 'company', 'address', 'phone', 'email']) {
      if (sender[key] !== undefined) out[key] = String(sender[key]).trim()
    }
    patch.sender = out as SettingsPatch['sender']
  }
  if (input.smtp && typeof input.smtp === 'object') {
    const smtp = input.smtp as Record<string, unknown>
    patch.smtp = {
      host: smtp.host !== undefined ? String(smtp.host).trim() : undefined,
      port: smtp.port !== undefined ? cleanPort(smtp.port, 465) : undefined,
      security: smtp.security !== undefined ? cleanSecurity(smtp.security) : undefined,
      user: smtp.user !== undefined ? String(smtp.user).trim() : undefined,
      from: smtp.from !== undefined ? String(smtp.from).trim() : undefined,
      fromName: smtp.fromName !== undefined ? String(smtp.fromName).trim() : undefined,
    }
    if (typeof smtp.password === 'string' && smtp.password) patch.smtp.password = smtp.password
    if (smtp.clearPassword === true) patch.smtp.clearPassword = true
  }
  if (input.imap && typeof input.imap === 'object') {
    const imap = input.imap as Record<string, unknown>
    patch.imap = {
      host: imap.host !== undefined ? String(imap.host).trim() : undefined,
      port: imap.port !== undefined ? cleanPort(imap.port, 993) : undefined,
      security: imap.security !== undefined ? cleanSecurity(imap.security) : undefined,
      user: imap.user !== undefined ? String(imap.user).trim() : undefined,
    }
    if (typeof imap.password === 'string' && imap.password) patch.imap.password = imap.password
    if (imap.clearPassword === true) patch.imap.clearPassword = true
  }
  if (input.customs && typeof input.customs === 'object') {
    const customs = input.customs as Record<string, unknown>
    patch.customs = {
      user: customs.user !== undefined ? String(customs.user).trim() : undefined,
      autoLogin: customs.autoLogin !== undefined ? customs.autoLogin !== false : undefined,
    }
    if (typeof customs.password === 'string' && customs.password) patch.customs.password = customs.password
    if (customs.clearPassword === true) patch.customs.clearPassword = true
  }
  if (input.send && typeof input.send === 'object') {
    patch.send = input.send as SettingsPatch['send']
  }
  if (input.automation && typeof input.automation === 'object') {
    const tier = (input.automation as Record<string, unknown>).tier
    if (tier === 'conservative' || tier === 'balanced' || tier === 'aggressive') {
      patch.automation = { tier }
    }
  }
  if (input.inbox && typeof input.inbox === 'object') {
    patch.inbox = input.inbox as SettingsPatch['inbox']
  }
  if (input.ui && typeof input.ui === 'object') {
    const theme = (input.ui as Record<string, unknown>).theme
    if (theme === 'light' || theme === 'dark') patch.ui = { theme }
  }
  if (input.migration && typeof input.migration === 'object') {
    const sourceDir = (input.migration as Record<string, unknown>).sourceDir
    if (typeof sourceDir === 'string') patch.migration = { sourceDir }
  }
  return patch
}

export function registerIpc(ctx: IpcContext): void {
  const { db, settings } = ctx

  const handle = <T>(channel: string, fn: (payload: any) => T | Promise<T>): void => {
    ipcMain.handle(channel, async (event: IpcMainInvokeEvent, payload: any) => {
      if (!ctx.isTrustedSender(event.sender.id)) {
        return { ok: false, error: '未授权的调用来源' }
      }
      try {
        return { ok: true, data: await fn(payload) }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        logger.warn(`IPC ${channel} 失败`, { message })
        return { ok: false, error: message }
      }
    })
  }

  handle<AppInfo>('app:info', () => {
    const counter = todayCounter(db, localDateKey())
    const smtp = settings.smtp()
    const imap = settings.imap()
    return {
      version: ctx.appVersion,
      dataDir: ctx.dataDir,
      dbPath: ctx.dbPath,
      tier: settings.tier(),
      unread: unreadCount(db),
      todaySent: counter.sent,
      dailyLimit: settings.send().dailyLimit,
      migrationDone: settings.getBool('migration.done', false),
      senderConfigured: missingSenderFields(settings.sender()).length === 0,
      smtpConfigured: Boolean(smtp.host && smtp.user && smtp.passwordConfigured),
      imapConfigured: Boolean(imap.host && imap.user && imap.passwordConfigured),
    }
  })

  handle('app:system-info', () => ({
    appVersion: ctx.appVersion,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    dataDir: ctx.dataDir,
    dbPath: ctx.dbPath,
    logsDir: ctx.logsDir,
  }))

  handle('app:open-data-dir', () => {
    ctx.openDataDir()
    return true
  })

  handle('app:set-theme', (theme: 'light' | 'dark') => {
    const next = theme === 'dark' ? 'dark' : 'light'
    settings.update({ ui: { theme: next } })
    ctx.applyTheme(next)
    return next
  })

  handle('app:set-autostart', (enabled: boolean) => {
    ctx.setAutoStart(Boolean(enabled))
    return { enabled: Boolean(enabled), effective: ctx.autoStartEffective }
  })

  const scheduleOverview = () => {
    const sync = ctx.getSyncState()
    return {
      schedules: listSchedules(db),
      sync: {
        enabled: settings.inbox().autoSync,
        intervalMinutes: settings.inbox().syncIntervalMinutes,
        lastRun: sync.lastRun,
        detail: sync.detail,
        ok: sync.ok,
      },
      autoStart: settings.getBool('app.autoStart', false),
      autoStartEffective: ctx.autoStartEffective,
    }
  }

  handle('schedules:list', () => scheduleOverview())

  handle('schedules:save', (payload: Record<string, unknown>) => {
    const id = Number(payload?.id)
    if (!id) fail('缺少任务 id')
    const updated = updateSchedule(db, id, {
      name: payload.name === undefined ? undefined : String(payload.name),
      spec: payload.spec === undefined ? undefined : (payload.spec as never),
      enabled: payload.enabled === undefined ? undefined : Boolean(payload.enabled),
      misfireGraceSeconds:
        payload.misfireGraceSeconds === undefined ? undefined : Number(payload.misfireGraceSeconds),
    })
    if (!updated) fail('任务不存在')
    ctx.jobRunner.reschedule()
    return scheduleOverview()
  })

  handle('schedules:run', async (id: number) => {
    const run = await ctx.jobRunner.runNow(Number(id))
    return { run, overview: scheduleOverview() }
  })

  handle('schedules:enablePipeline', async () => {
    const smtp = settings.smtp()
    const imap = settings.imap()
    let customsLoggedIn = false
    try {
      customsLoggedIn = (await ctx.tradeAi.status()).loggedIn
    } catch {
      customsLoggedIn = false
    }
    const blockers = pipelineBlockers({
      sender: settings.sender(),
      smtpReady: Boolean(smtp.host && smtp.user && smtp.passwordConfigured),
      imapReady: Boolean(imap.host && imap.user && imap.passwordConfigured),
      customsLoggedIn,
      activeTemplates: listTemplates(db).filter((item) => item.enabled && item.isActive).length,
    })
    if (blockers.length) {
      return { ok: false, blockers, overview: scheduleOverview() }
    }
    applyPipeline(db, settings)
    ctx.jobRunner.reschedule()
    ctx.scheduler.reschedule()
    return { ok: true, blockers: [], overview: scheduleOverview() }
  })

  handle('schedules:history', (payload: { scheduleId?: number; limit?: number } | undefined) => {
    const scheduleId = payload?.scheduleId ? Number(payload.scheduleId) : undefined
    return listJobRuns(db, scheduleId, payload?.limit ?? 30)
  })

  handle('settings:get', () => settings.readAll())

  handle('settings:save', (payload: Record<string, unknown>) => {
    const next = settings.update(sanitizePatch(payload || {}))
    ctx.scheduler.reschedule()
    ctx.applyTheme(next.ui.theme)
    return next
  })

  handle<ConnectionTestResult>('settings:test-smtp', async (input: Record<string, unknown>) => {
    const stored = settings.smtpCredentials()
    const config: SmtpConfig = {
      host: String(input.host || '').trim(),
      port: cleanPort(input.port, 465),
      security: cleanSecurity(input.security),
      user: String(input.user || '').trim(),
      password: typeof input.password === 'string' && input.password ? input.password : stored.password,
      from: String(input.from || '').trim() || String(input.user || '').trim(),
      fromName: String(input.fromName || '').trim(),
    }
    if (!config.host) fail('SMTP 服务器地址为空')
    if (!config.user) fail('SMTP 账号为空')
    if (!config.password) fail('SMTP 授权码为空（首次请先填写并保存）')
    const result = await verifySmtp(config)
    return {
      ...result,
      hint: result.ok
        ? undefined
        : /auth|login|535|530/i.test(result.detail)
          ? '企业邮要填「客户端授权码」，不是网页登录密码'
          : /ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(result.detail)
            ? '检查服务器地址与端口；465 走 SSL，587 走 STARTTLS'
            : undefined,
    }
  })

  handle<ConnectionTestResult>('settings:test-imap', async (input: Record<string, unknown>) => {
    const stored = settings.imapCredentials()
    const password =
      typeof input.password === 'string' && input.password ? input.password : stored.password
    if (!password) fail('IMAP 授权码为空（首次请先填写并保存）')
    return testImapConnection({
      host: String(input.host || '').trim(),
      port: cleanPort(input.port, 993),
      security: cleanSecurity(input.security),
      user: String(input.user || '').trim(),
      password,
    })
  })

  handle('settings:test-send', async (input: Record<string, unknown>) => {
    const to = normalizeEmail(String(input.to || ''))
    const subject = String(input.subject || '').trim()
    const body = String(input.body || '')
    if (!EMAIL_RE.test(to)) fail('测试收件邮箱格式不正确')
    if (!subject) fail('测试邮件主题为空')
    if (/TODO_/i.test(subject + body)) fail('内容里还有 TODO_ 占位符')
    const missing = missingSenderFields(settings.sender())
    if (missing.length) fail(`发件人信息不完整：缺少 ${missing.join('、')}`)
    const config = settings.smtpCredentials()
    if (!config.host || !config.user || !config.password) fail('SMTP 未配置完整')
    const fromDomain = domainOf(config.from || config.user) || 'localhost'
    const messageId = `<${randomUUID()}@${fromDomain}>`
    const mailer = createSmtpMailer(config)
    try {
      await mailer.send({ to, toName: '', companyName: '测试', subject, body, messageId })
      return { ok: true, detail: `已发送到 ${to}，请到收件箱确认排版与送达` }
    } finally {
      mailer.close()
    }
  })

  const resolveLeadsDir = (payload: { sourceDir?: string } | undefined): string => {
    const dir = String(payload?.sourceDir || settings.get('migration.sourceDir') || '').trim()
    if (!dir) fail('请先指定 leads 目录')
    settings.set('migration.sourceDir', dir)
    return dir
  }

  handle('leads:scan', (payload: { sourceDir?: string } | undefined) => scanLeads(db, resolveLeadsDir(payload)))

  // 退出/忘记账号后会话已经清掉，不必再打开登录窗口探测，直接按设置返回
  const clearedCustomsStatus = (): CustomsAuthStatus => {
    const customs = settings.customs()
    return {
      loggedIn: false,
      checkedAt: new Date().toISOString(),
      mode: 'none',
      user: customs.user,
      accountConfigured: Boolean(customs.user && customs.passwordConfigured),
      autoLogin: customs.autoLogin,
    }
  }

  handle('customs:status', () => ctx.tradeAi.status())
  handle('customs:login', () => ctx.tradeAi.login())
  // 先真登录验证账号密码，成功了才落盘；失败的账号不会被保存
  handle('customs:save-account', async (input: { user?: string; password?: string }) => {
    const user = String(input?.user || '').trim()
    const password = String(input?.password || '')
    if (!user) fail('易查云账号不能为空')
    if (!password) fail('易查云密码不能为空')
    await ctx.tradeAi.signIn(user, password)
    settings.update({ customs: { user, password, autoLogin: true } })
    return ctx.tradeAi.status()
  })
  handle('customs:auto-login', async () => {
    const customs = settings.customs()
    if (!customs.user || !customs.passwordConfigured) fail('还没有保存易查云账号密码')
    settings.update({ customs: { autoLogin: true } })
    return ctx.tradeAi.autoLogin()
  })
  handle('customs:forget-account', async () => {
    settings.update({ customs: { user: '', clearPassword: true, autoLogin: false } })
    await ctx.tradeAi.logout()
    return clearedCustomsStatus()
  })
  handle('customs:logout', async () => {
    // 退出登录同时关掉自动登录，否则下次 status 会立刻用保存的账号登回来
    settings.update({ customs: { autoLogin: false } })
    await ctx.tradeAi.logout()
    return clearedCustomsStatus()
  })
  handle('customs:query', (input: unknown) => ctx.tradeAi.query(input as never))
  handle('customs:import', (payload: { query: unknown; rows: unknown[] }) =>
    importCustomsBuyers(db, payload.query as never, (payload.rows || []) as never),
  )
  handle('customs:history', () => listCustomsRuns(db, 10))

  handle('leads:findEmails', (payload: { companyId: number; useSearch?: boolean }) =>
    findCompanyEmails(db, Number(payload.companyId), { useSearch: Boolean(payload.useSearch) }),
  )
  handle('leads:doctor', (payload: { sourceDir?: string } | undefined) =>
    checkLeadsEnvironment(db, resolveLeadsDir(payload)),
  )

  handle('leads:choose-dir', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择 leads 目录',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: settings.get('migration.sourceDir') || undefined,
    })
    if (result.canceled || !result.filePaths.length) return null
    settings.set('migration.sourceDir', result.filePaths[0])
    return result.filePaths[0]
  })

  handle('leads:import', (payload: { sourceDir?: string; policy?: string } | undefined) => {
    const dir = resolveLeadsDir(payload)
    const policy = payload?.policy === 'overwrite' ? 'overwrite' : 'keep'
    const done = settings.getBool('migration.done', false)
    const report = importLeadsCsv(db, settings, dir, done, {
      policy,
      mode: done ? 'incremental' : 'initial',
    })
    ctx.refreshTray()
    return report
  })

  handle('migration:status', () => {
    const count = (sql: string) => db.prepare(sql).get<{ n: number }>()?.n ?? 0
    return {
      done: settings.getBool('migration.done', false),
      lastRun: settings.get('migration.lastRun'),
      sourceDir: settings.get('migration.sourceDir'),
      counts: {
        companies: count('SELECT COUNT(*) AS n FROM companies'),
        contacts: count('SELECT COUNT(*) AS n FROM contacts'),
        messages: count('SELECT COUNT(*) AS n FROM messages'),
        inbound: count('SELECT COUNT(*) AS n FROM inbound'),
        optouts: count('SELECT COUNT(*) AS n FROM optouts'),
      },
    }
  })

  handle('migration:run', (input: Record<string, unknown>) => {
    const sourceDir = String(input?.sourceDir || settings.get('migration.sourceDir') || '').trim()
    if (!sourceDir) fail('请先指定 leads 目录')
    const report = importLeadsCsv(db, settings, sourceDir, Boolean(input?.force))
    ctx.refreshTray()
    return report
  })

  handle('dashboard:stats', () => dashboardStats(db, settings))
  handle('dashboard:drill', (payload: { dimension?: string; key?: string; limit?: number } | undefined) => {
    const dimension = payload?.dimension === 'nature' ? 'nature' : 'country'
    const key = String(payload?.key || '').trim()
    if (!key) fail('缺少下钻维度')
    return dashboardDrill(db, dimension, key, payload?.limit ?? 50)
  })

  handle('companies:list', (filters: unknown) => listCompanies(db, (filters || {}) as never))
  handle('companies:facets', () => companyFacets(db))
  handle('companies:create', (payload: Record<string, unknown>) => {
    const created = createCompany(db, payload as never)
    if (!created) fail('新增失败：公司名不能为空，或编号已存在')
    return created
  })
  handle('companies:get', (id: number) => getCompany(db, Number(id)))
  handle('companies:update', (payload: { id: number; patch: Record<string, unknown> }) => {
    const updated = updateCompany(db, Number(payload.id), payload.patch as never)
    if (!updated) fail('公司不存在')
    return updated
  })
  handle('companies:exclude', (id: number) => {
    const updated = excludeCompany(db, Number(id))
    if (!updated) fail('公司不存在')
    return updated
  })
  handle('companies:contacts', (id: number) => listContacts(db, Number(id)))

  handle('contacts:add', (payload: { companyId: number; input: ContactCreateInput }) =>
    addContact(db, Number(payload.companyId), payload.input),
  )
  handle('contacts:addMany', (payload: { companyId: number; inputs: ContactCreateInput[] }) =>
    addContacts(db, Number(payload.companyId), payload.inputs || []),
  )
  handle('contacts:update', (payload: { id: number; patch: ContactPatch }) =>
    updateContact(db, Number(payload.id), payload.patch || {}),
  )

  handle('templates:list', () => listTemplates(db))
  handle('templates:create', (payload: TemplateCreateInput) => {
    const segment = payload.segment
    if (!segment || !SEGMENT_LABEL[segment]) fail('适用分段不合法')
    const name = String(payload.name || '').trim()
    const subject = String(payload.subject || '')
    const body = String(payload.body || '')
    if (!name) fail('模板名不能为空')
    if (!subject.trim()) fail('主题不能为空')
    if (!body.trim()) fail('正文不能为空')
    const validation = validateTemplate({ segment, subject, body }, settings)
    if (payload.enabled !== false && !validation.ok) fail(validation.errors.join('；'))
    const template = createTemplate(db, {
      name,
      segment,
      subject,
      body,
      enabled: payload.enabled !== false,
      active: Boolean(payload.active),
    })
    return { template, validation }
  })
  handle('templates:activate', (id: number) => {
    const template = activateTemplate(db, Number(id))
    if (!template) fail('模板不存在')
    return { template, templates: listTemplates(db) }
  })
  handle('templates:preview', (draft: { segment: 'mining' | 'dealer' | 'cn'; subject: string; body: string }) => {
    const preview = previewTemplate(draft, settings)
    return { ...preview, validation: validateTemplate(draft, settings) }
  })
  handle('templates:save', (payload: { id: number; name?: string; subject?: string; body?: string; enabled?: boolean }) => {
    const current = getTemplate(db, Number(payload.id))
    if (!current) fail('模板不存在')
    const nextDraft = {
      segment: current.segment,
      subject: payload.subject ?? current.subject,
      body: payload.body ?? current.body,
    }
    const validation = validateTemplate(nextDraft, settings)
    if (payload.enabled && !validation.ok) {
      fail(validation.errors.join('；'))
    }
    const updated = updateTemplate(db, current.id, {
      name: payload.name,
      subject: payload.subject,
      body: payload.body,
      enabled: payload.enabled,
    })
    return { template: updated, validation }
  })
  const sendDirect = async (to: string, subject: string, body: string) => {
    if (/TODO_/i.test(subject + body)) fail('内容里还有 TODO_ 占位符')
    const missing = missingSenderFields(settings.sender())
    if (missing.length) fail(`发件人信息不完整：缺少 ${missing.join('、')}`)
    const config = settings.smtpCredentials()
    if (!config.host || !config.user || !config.password) fail('SMTP 未配置完整')
    const fromDomain = domainOf(config.from || config.user) || 'localhost'
    const messageId = `<${randomUUID()}@${fromDomain}>`
    const mailer = createSmtpMailer(config)
    try {
      await mailer.send({ to, toName: '', companyName: '测试', subject, body, messageId })
      return { ok: true, detail: `已发送到 ${to}` }
    } finally {
      mailer.close()
    }
  }

  handle('templates:test-send', async (input: Record<string, unknown>) => {
    const to = normalizeEmail(String(input.to || settings.sender().email || ''))
    if (!EMAIL_RE.test(to)) fail('请先填写一个有效的测试收件邮箱')
    const template = getTemplate(db, Number(input.id))
    if (!template) fail('模板不存在')
    const rendered = previewTemplate(
      { segment: template.segment, subject: template.subject, body: template.body },
      settings,
    )
    return sendDirect(to, rendered.subject, rendered.body)
  })

  handle('messages:list', (filters: unknown) => listMessages(db, (filters || {}) as never))
  handle('messages:counts', () => messageCounts(db))
  handle('messages:get', (id: number) => getMessage(db, Number(id)))
  handle('messages:update', (payload: { id: number; patch: { subject?: string; body?: string } }) => {
    const current = getMessage(db, Number(payload.id))
    if (!current) fail('草稿不存在')
    return updateMessageContent(
      db,
      current.id,
      payload.patch?.subject ?? current.subject,
      payload.patch?.body ?? current.body,
    )
  })
  handle('messages:approve', (id: number) => {
    const updated = approveMessage(db, Number(id))
    if (!updated) fail('草稿不存在')
    return updated
  })
  handle('messages:approve-many', (ids: number[]) => {
    let count = 0
    for (const id of Array.isArray(ids) ? ids : []) {
      if (approveMessage(db, Number(id))) count += 1
    }
    return { count }
  })
  handle('messages:reject', (id: number) => {
    const updated = skipMessage(db, Number(id), '人工跳过')
    if (!updated) fail('草稿不存在')
    return updated
  })
  handle('messages:generate', () => {
    const result = generateDrafts(db, settings)
    return result
  })
  handle('messages:rerender', (ids: number[]) => rerenderMessages(db, settings, Array.isArray(ids) ? ids.map(Number) : []))
  handle('messages:precheck', (ids: number[]) => precheckMessages(db, settings, Array.isArray(ids) ? ids.map(Number) : []))
  handle('messages:send', (input: { ids: number[]; confirmWarnings?: boolean }) => {
    if (activeSendJob) fail('已有发送任务在进行中，等它结束再发')
    const ids = (Array.isArray(input?.ids) ? input.ids : []).map(Number)
    if (!ids.length) fail('没有选中要发送的邮件')
    const pre = precheckMessages(db, settings, ids)
    const sendable = pre.items.filter((item) => item.blockers.length === 0)
    if (!sendable.length) fail('全部被红线拦截，未发送。请看预检原因')
    const warned = sendable.filter((item) => item.warnings.length > 0)
    if (warned.length && !input?.confirmWarnings) {
      fail(`有 ${warned.length} 条发送警告（时段或额度），确认后再发`)
    }
    const jobId = `job-${Date.now().toString(36)}`
    activeSendJob = jobId
    const sendableIds = sendable.map((item) => item.id)
    void runSendJob({
      db,
      settings,
      ids: sendableIds,
      jobId,
      onProgress: (progress) => ctx.emit('event:send-progress', progress),
    })
      .then((summary) => {
        ctx.emit('event:send-done', summary)
        ctx.refreshTray()
      })
      .catch((error: Error) => {
        logger.error('发送任务异常', { message: error.message })
        ctx.emit('event:send-done', {
          jobId,
          sent: 0,
          failed: 0,
          blocked: 0,
          cancelled: false,
          message: error.message,
        })
      })
      .finally(() => {
        if (activeSendJob === jobId) activeSendJob = null
      })
    return { jobId, total: sendableIds.length }
  })
  handle('messages:cancel', (jobId: string) => {
    cancelSend(String(jobId))
    return true
  })

  handle('inbox:list', (filters: unknown) => listInbound(db, (filters || {}) as never))
  handle('inbox:get', (id: number) => getInbound(db, Number(id)))
  handle('inbox:mark-read', (payload: { id: number; read: boolean }) => {
    markInboundRead(db, Number(payload.id), Boolean(payload.read))
    const unread = unreadCount(db)
    ctx.emit('event:unread', unread)
    ctx.refreshTray()
    return unread
  })
  handle('inbox:mark-all-read', () => {
    const changed = markAllInboundRead(db)
    ctx.emit('event:unread', 0)
    ctx.refreshTray()
    return { changed }
  })
  handle('inbox:unread', () => unreadCount(db))
  handle('inbox:counts', () => inboxCounts(db))
  handle('inbox:optout', (payload: { email: string; contactId?: number }) => {
    const email = normalizeEmail(payload?.email || '')
    if (!email) fail('邮箱为空')
    insertOptout(db, email, '人工加入退订', 'manual')
    if (payload?.contactId) setContactValid(db, Number(payload.contactId), false)
    return { ok: true }
  })
  handle('inbox:sync', async () => {
    const result = await ctx.scheduler.trigger()
    return result ?? ctx.scheduler.getState()
  })

  // 兜底：未匹配的 IPC 调用
  logger.info('IPC 已注册', { appId: APP_ID, nativeTheme: nativeTheme.themeSource })
}
