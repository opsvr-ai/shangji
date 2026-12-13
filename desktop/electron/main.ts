import { app, dialog, nativeImage, nativeTheme, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { openDb, type Database } from './db'
import { currentVersion, migrate } from './db/migrations'
import { seedDefaults } from './db/seed'
import { initLogger, logger, maskEmail } from './logger'
import { SettingsService } from './services/settings'
import { createElectronSecretBox } from './services/secrets'
import { syncInbox, testImapConnection } from './services/imap'
import { InboxScheduler } from './services/scheduler'
import { JobRunner } from './services/jobRunner'
import { createTaskHandlers } from './services/tasks'
import { importLeadsCsv } from './services/csvImport'
import { unreadCount } from './repos/inbox'
import { getTemplateBySegment } from './repos/templates'
import { previewTemplate } from './services/templateService'
import { createSmtpMailer, verifySmtp } from './services/mailer'
import { AppTray } from './tray'
import { createMainWindow } from './window'
import { registerIpc } from './ipc'
import { notifyDesktop, notifyNewInbound } from './notify'
import { setupApplicationMenu } from './menu'
import { TradeAiService, maskAccount } from './services/tradeai'
import { renderIcon } from './services/icon'
import { EMAIL_RE } from './shared/constants'
import { domainOf } from './shared/util'
import { loginItemConfig, shouldStartHidden as resolveStartHidden } from './shared/platform'
import type { SyncNewItem, SyncResult } from './shared/types'

const isSmoke = process.argv.includes('--smoke')
const migrateArg = process.argv.find((arg) => arg.startsWith('--migrate='))
const screenshotArg = process.argv.find((arg) => arg.startsWith('--screenshot='))
const sizeArg = process.argv.find((arg) => arg.startsWith('--size='))
const screenshotPath = screenshotArg ? screenshotArg.split('=')[1] : ''
const routeArg = process.argv.find((arg) => arg.startsWith('--route='))
const routePath = routeArg ? routeArg.split('=')[1] : ''
const afterLoadArg = process.argv.find((arg) => arg.startsWith('--after-load-file='))
const afterLoadFile = afterLoadArg ? afterLoadArg.split('=')[1] : ''
const checkMailMode = process.argv.includes('--check-mail')
const sendTestArg = process.argv.find((arg) => arg.startsWith('--send-test='))
const checkCustomsMode = process.argv.includes('--check-customs')
const setCustomsArg = process.argv.find((arg) => arg.startsWith('--set-customs-account='))
const customsAccount = setCustomsArg ? setCustomsArg.split('=')[1] || '' : ''
const batchMode =
  isSmoke ||
  Boolean(migrateArg) ||
  Boolean(screenshotPath) ||
  checkMailMode ||
  Boolean(sendTestArg) ||
  checkCustomsMode ||
  Boolean(setCustomsArg)

const [winWidth, winHeight] = sizeArg
  ? (sizeArg.split('=')[1] || '1440x900').split('x').map((v) => Number(v) || 0)
  : [1440, 900]

let win: ReturnType<typeof createMainWindow> | null = null
let tray: AppTray | null = null
let tradeAi: TradeAiService | null = null
let db: Database | null = null
let settings: SettingsService | null = null
let scheduler: InboxScheduler | null = null
let jobRunner: JobRunner | null = null
let quitting = false
let dataDir = ''
let dbPath = ''
let logsDir = ''

/** macOS 登录项启动时不会带 --hidden，需要问系统是不是登录启动。 */
function shouldStartHidden(): boolean {
  let wasOpenedAtLogin = false
  if (process.platform === 'darwin') {
    try {
      wasOpenedAtLogin = app.getLoginItemSettings().wasOpenedAtLogin
    } catch {
      wasOpenedAtLogin = false
    }
  }
  return resolveStartHidden({ platform: process.platform, argv: process.argv, wasOpenedAtLogin })
}

// 固定应用名：开发态与安装包的 userData 必须是同一个目录
app.setName('商机运营台')

// 允许把 Electron 自身的 userData 也指到工作区（测试/截图/绿色运行）
if (process.env.LEADSOPS_USER_DATA) {
  app.setPath('userData', process.env.LEADSOPS_USER_DATA)
}

function emit(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function showWindow(): void {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function defaultLeadsDir(): string {
  const candidates = [
    process.env.LEADSOPS_LEADS_DIR,
    path.resolve(app.getAppPath(), '..', 'leads'),
    path.resolve(process.cwd(), '..', 'leads'),
  ].filter(Boolean) as string[]
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch {
      /* ignore */
    }
  }
  return path.join(app.getPath('documents'), 'leads')
}

async function runSync(): Promise<SyncResult> {
  if (!db || !settings) throw new Error('数据库未初始化')
  const result = await syncInbox(db, settings)
  const unread = unreadCount(db)
  emit('event:unread', unread)
  tray?.update(unread)
  if (result.ok && result.newItems.length) {
    emit('event:inbox-new', result.newItems)
    if (settings.inbox().notify) notifyNewInbound(result.newItems, showWindow)
  }
  return result
}

function cleanup(): void {
  quitting = true
  scheduler?.stop()
  jobRunner?.stop()
  tradeAi?.dispose()
  tray?.destroy()
  if (db) {
    try {
      db.close()
    } catch {
      /* ignore */
    }
    db = null
  }
}

async function runMailCli(service: SettingsService): Promise<boolean> {
  const smtp = service.smtpCredentials()
  const imap = service.imapCredentials()
  const payload: Record<string, unknown> = { user: smtp.user ? maskEmail(smtp.user) : '' }
  let allOk = true

  if (checkMailMode) {
    payload.smtp =
      smtp.host && smtp.user && smtp.password
        ? await verifySmtp(smtp)
        : { ok: false, detail: 'SMTP 未配置完整（服务器/账号/授权码）', latencyMs: 0 }
    payload.imap =
      imap.host && imap.user && imap.password
        ? await testImapConnection(imap)
        : { ok: false, detail: 'IMAP 未配置完整（服务器/账号/授权码）', latencyMs: 0 }
    allOk = Boolean((payload.smtp as { ok: boolean }).ok && (payload.imap as { ok: boolean }).ok)
  }

  if (sendTestArg) {
    const to = sendTestArg.split('=')[1] || ''
    try {
      if (!EMAIL_RE.test(to)) throw new Error('测试收件邮箱格式不正确')
      if (!smtp.host || !smtp.user || !smtp.password) throw new Error('SMTP 未配置完整')
      const template = getTemplateBySegment(db!, 'mining')
      if (!template) throw new Error('缺少矿山模板')
      const rendered = previewTemplate(
        { segment: 'mining', subject: template.subject, body: template.body },
        service,
      )
      const fromDomain = domainOf(smtp.from || smtp.user) || 'localhost'
      const mailer = createSmtpMailer(smtp)
      try {
        await mailer.send({
          to,
          toName: '',
          companyName: '测试',
          subject: `[测试] ${rendered.subject}`,
          body: rendered.body,
          messageId: `<${randomUUID()}@${fromDomain}>`,
        })
      } finally {
        mailer.close()
      }
      payload.test = { ok: true, detail: `已发送到 ${maskEmail(to)}` }
    } catch (error) {
      payload.test = { ok: false, detail: (error as Error).message }
      allOk = false
    }
  }

  console.log(`[mail] ${JSON.stringify(payload)}`)
  return allOk
}

async function bootstrap(): Promise<void> {
  // Windows 任务栏图标交给 exe 资源；不要显式 setAppUserModelId，否则缓存会退回 Electron 原子图标
  dataDir = process.env.LEADSOPS_DATA_DIR || path.join(app.getPath('userData'), 'data')
  logsDir = path.join(dataDir, 'logs')
  fs.mkdirSync(dataDir, { recursive: true })
  initLogger(logsDir)
  dbPath = process.env.LEADSOPS_DB || path.join(dataDir, 'leads.db')

  db = openDb(dbPath)
  const applied = migrate(db)
  seedDefaults(db)
  settings = new SettingsService(db, createElectronSecretBox())
  if (!settings.get('migration.sourceDir')) {
    settings.set('migration.sourceDir', defaultLeadsDir())
  }
  nativeTheme.themeSource = settings.get('ui.theme', 'light') === 'dark' ? 'dark' : 'light'
  if (process.platform === 'darwin') {
    setupApplicationMenu()
    app.setAboutPanelOptions({
      applicationName: '商机运营台',
      applicationVersion: app.getVersion(),
      copyright: 'Copyright © 2026 Tianjin Greentag Technology Co., Ltd.',
    })
    app.dock?.setIcon(nativeImage.createFromBuffer(renderIcon()))
  }
  logger.info('数据库就绪', { dbPath, applied, schema: currentVersion(db) })

  if (checkMailMode || sendTestArg) {
    const ok = await runMailCli(settings)
    cleanup()
    app.exit(ok ? 0 : 1)
    return
  }

  if (checkCustomsMode || setCustomsArg) {
    tradeAi = new TradeAiService({ account: () => settings!.customsCredentials() })
    const payload: Record<string, unknown> = { command: setCustomsArg ? 'set-account' : 'check' }
    try {
      if (setCustomsArg) {
        const user = customsAccount.trim()
        const password = String(process.env.LEADSOPS_CUSTOMS_PASSWORD || '')
        if (!user) throw new Error('缺少账号：--set-customs-account=<账号>')
        if (!password) throw new Error('缺少密码：用环境变量 LEADSOPS_CUSTOMS_PASSWORD 传，避免写进命令行历史')
        await tradeAi.signIn(user, password)
        settings.update({ customs: { user, password, autoLogin: true } })
      }
      const status = await tradeAi.status()
      payload.ok = status.loggedIn
      payload.result = {
        loggedIn: status.loggedIn,
        mode: status.mode,
        user: maskAccount(status.user),
        accountConfigured: status.accountConfigured,
        autoLogin: status.autoLogin,
        expiresAt: status.expiresAt,
        error: status.error,
      }
    } catch (error) {
      payload.ok = false
      payload.error = error instanceof Error ? error.message : String(error)
    }
    console.log(`[customs] ${JSON.stringify(payload)}`)
    cleanup()
    app.exit(payload.ok ? 0 : 1)
    return
  }

  if (migrateArg) {
    const sourceDir = migrateArg.split('=')[1] || settings.get('migration.sourceDir')
    settings.set('migration.sourceDir', sourceDir)
    const report = importLeadsCsv(db, settings, sourceDir, true)
    console.log(`[migrate] ${JSON.stringify(report)}`)
    cleanup()
    app.exit(report.ok ? 0 : 1)
    return
  }

  if (isSmoke) {
    const count = (sql: string) => db!.prepare(sql).get<{ n: number }>()?.n ?? 0
    const payload = {
      ok: true,
      version: app.getVersion(),
      dbPath,
      schemaVersion: currentVersion(db),
      appliedMigrations: applied,
      counts: {
        companies: count('SELECT COUNT(*) AS n FROM companies'),
        contacts: count('SELECT COUNT(*) AS n FROM contacts'),
        messages: count('SELECT COUNT(*) AS n FROM messages'),
        inbound: count('SELECT COUNT(*) AS n FROM inbound'),
        optouts: count('SELECT COUNT(*) AS n FROM optouts'),
        templates: count('SELECT COUNT(*) AS n FROM templates'),
      },
      migrationDone: settings.getBool('migration.done', false),
    }
    console.log(`[smoke] ${JSON.stringify(payload)}`)
    cleanup()
    app.exit(0)
    return
  }

  scheduler = new InboxScheduler({
    intervalMinutes: () => settings!.inbox().syncIntervalMinutes,
    enabled: () => settings!.inbox().autoSync,
    run: runSync,
    onState: (state) => emit('event:sync-state', state),
  })

  tradeAi = new TradeAiService({ account: () => settings!.customsCredentials() })
  jobRunner = new JobRunner({
    db,
    tasks: createTaskHandlers({ db, settings, dataDir, emit, notify: notifyDesktop, tradeAi }),
    emit,
    notify: notifyDesktop,
  })

  const applyAutoStart = (enabled: boolean): void => {
    if (!app.isPackaged) return
    app.setLoginItemSettings(loginItemConfig(process.platform, enabled))
  }
  if (app.isPackaged && settings.getBool('app.autoStart', false)) applyAutoStart(true)

  registerIpc({
    db,
    settings,
    scheduler,
    jobRunner,
    autoStartEffective: app.isPackaged,
    setAutoStart: (enabled: boolean) => {
      settings!.set('app.autoStart', enabled)
      applyAutoStart(enabled)
    },
    getSyncState: () => scheduler!.getState(),
    tradeAi: tradeAi!,
    appVersion: app.getVersion(),
    dataDir,
    dbPath,
    logsDir,
    emit,
    isTrustedSender: (id) => Boolean(win && !win.isDestroyed() && win.webContents.id === id),
    notify: (items: SyncNewItem[]) => notifyNewInbound(items, showWindow),
    refreshTray: () => {
      if (tray && db) tray.update(unreadCount(db))
    },
    openDataDir: () => {
      void shell.openPath(dataDir)
    },
    applyTheme: (theme) => {
      nativeTheme.themeSource = theme
    },
  })

  win = createMainWindow({
    preload: path.join(__dirname, 'preload.js'),
    rendererFile: path.join(__dirname, '..', 'renderer', 'index.html'),
    devUrl: process.env.VITE_DEV_SERVER_URL,
    width: winWidth || 1440,
    height: winHeight || 900,
    showOnReady: !shouldStartHidden(),
    onCloseToTray: () => !quitting,
  })

  tray = new AppTray({
    onOpen: showWindow,
    onSync: () => {
      void scheduler?.trigger()
    },
    onQuit: () => {
      quitting = true
      app.quit()
    },
  })
  tray.init(unreadCount(db))
  scheduler.start()
  jobRunner.start()

  if (screenshotPath) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void (async () => {
          try {
            if (routePath) {
              await win!.webContents.executeJavaScript(`location.hash = ${JSON.stringify(routePath)}`)
              await new Promise((resolve) => setTimeout(resolve, 1200))
            }
            if (afterLoadFile) {
              const script = fs.readFileSync(afterLoadFile, 'utf8')
              await win!.webContents.executeJavaScript(script)
              await new Promise((resolve) => setTimeout(resolve, 1000))
            }
            win!.webContents.sendInputEvent({ type: 'mouseMove', x: 4, y: 4 })
            await new Promise((resolve) => setTimeout(resolve, 300))
            const image = await win!.webContents.capturePage()
            fs.mkdirSync(path.dirname(screenshotPath), { recursive: true })
            fs.writeFileSync(screenshotPath, image.toPNG())
            console.log(`[screenshot] ${screenshotPath}`)
          } catch (error) {
            console.error('[screenshot] failed', error)
          }
          quitting = true
          app.quit()
        })()
      }, 2500)
    })
  }

  app.on('before-quit', cleanup)
  app.on('window-all-closed', () => {
    // 常驻托盘：窗口关闭不退出
  })
  app.on('activate', showWindow)
}

if (!batchMode && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  if (!batchMode) app.on('second-instance', () => showWindow())
  app
    .whenReady()
    .then(bootstrap)
    .catch((error: Error) => {
      logger.error('启动失败', { message: error.message, stack: error.stack })
      dialog.showErrorBox('商机运营台启动失败', error.message || String(error))
      cleanup()
      app.exit(1)
    })
}
