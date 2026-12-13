import { randomUUID } from 'node:crypto'
import type { Database } from '../db'
import type { PrecheckItem, PrecheckResult, SendProgressItem, SendSummary } from '../shared/types'
import { domainOf, localDateKey, normalizeEmail } from '../shared/util'
import { logger } from '../logger'
import type { SettingsService } from './settings'
import { evaluatePolicy, type PolicyContext } from './policy'
import { classifySmtpError, createSmtpMailer, type Mailer } from './mailer'
import {
  bumpCounter,
  domainSentSince,
  getMessages,
  getSendContext,
  insertSendLog,
  markFailed,
  markSending,
  markSent,
  sentCompanyExists,
  sentEmailExists,
  todayCounter,
  type MessageSendContext,
} from '../repos/messages'
import { optoutEmails, touchContact } from '../repos/inbox'

export interface SendOptions {
  db: Database
  settings: SettingsService
  ids: number[]
  jobId: string
  confirmWarnings?: boolean
  onProgress?: (item: SendProgressItem) => void
  mailerFactory?: () => Mailer
  sleep?: (ms: number) => Promise<void>
  now?: () => Date
  random?: () => number
}

const cancels = new Map<string, boolean>()

export function cancelSend(jobId: string): void {
  cancels.set(jobId, true)
}

interface ContextCache {
  day: string
  sinceIso: string
  base: Omit<PolicyContext, 'domainSentToday' | 'alreadySentEmail' | 'alreadySentCompany'>
  domainCounts: Map<string, number>
  emailSent: Map<string, boolean>
  companySent: Map<number, boolean>
}

function startOfLocalDay(now: Date): Date {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  return date
}

function buildCache(db: Database, settings: SettingsService, now: Date): ContextCache {
  const day = localDateKey(now)
  const send = settings.send()
  const counter = todayCounter(db, day)
  return {
    day,
    sinceIso: startOfLocalDay(now).toISOString(),
    base: {
      sender: settings.senderForPolicy(),
      dailyLimit: send.dailyLimit,
      domainLimit: send.domainLimit,
      todaySent: counter.sent,
      optoutEmails: optoutEmails(db),
      window: {
        windowStart: send.windowStart,
        windowEnd: send.windowEnd,
        weekdaysOnly: send.weekdaysOnly,
      },
      now,
    },
    domainCounts: new Map(),
    emailSent: new Map(),
    companySent: new Map(),
  }
}

function policyFor(
  db: Database,
  cache: ContextCache,
  message: MessageSendContext,
): ReturnType<typeof evaluatePolicy> {
  const email = normalizeEmail(message.toEmail)
  const domain = domainOf(email)
  if (!cache.domainCounts.has(domain)) {
    cache.domainCounts.set(domain, domainSentSince(db, domain, cache.sinceIso))
  }
  if (!cache.emailSent.has(email)) {
    cache.emailSent.set(email, sentEmailExists(db, email))
  }
  if (message.companyId !== null && !cache.companySent.has(message.companyId)) {
    cache.companySent.set(message.companyId, sentCompanyExists(db, message.companyId))
  }
  const context: PolicyContext = {
    ...cache.base,
    domainSentToday: cache.domainCounts.get(domain) ?? 0,
    alreadySentEmail: cache.emailSent.get(email) ?? false,
    alreadySentCompany: message.companyId !== null ? cache.companySent.get(message.companyId) ?? false : false,
  }
  return evaluatePolicy(
    {
      subject: message.subject,
      body: message.body,
      toEmail: message.toEmail,
      companyName: message.companyName,
      firstName: message.toName,
      contact: { valid: Boolean(message.contactValid), matchType: message.contactMatch },
      companyDomain: message.companyDomain,
    },
    context,
  )
}

export function precheckMessages(db: Database, settings: SettingsService, ids: number[], now = new Date()): PrecheckResult {
  const cache = buildCache(db, settings, now)
  const messages = getMessages(db, ids)
  const items: PrecheckItem[] = messages.map((message) => {
    const context = getSendContext(db, message.id)
    const result = context
      ? policyFor(db, cache, context)
      : {
          blockers: [{ code: 'MISSING_MESSAGE', message: '草稿不存在或已被删除' }],
          warnings: [],
        }
    return {
      id: message.id,
      toEmail: message.toEmail,
      companyName: message.companyName,
      subject: message.subject,
      status: message.status,
      blockers: result.blockers,
      warnings: result.warnings,
    }
  })
  const sendable = items.filter((item) => item.blockers.length === 0).length
  return {
    items,
    summary: {
      total: items.length,
      sendable,
      blocked: items.length - sendable,
      warned: items.filter((item) => item.warnings.length > 0).length,
      todaySent: cache.base.todaySent,
      dailyLimit: cache.base.dailyLimit,
      remaining: Math.max(0, cache.base.dailyLimit - cache.base.todaySent),
    },
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function sleepCancellable(ms: number, jobId: string, sleep: (ms: number) => Promise<void>): Promise<void> {
  const step = 200
  let left = ms
  while (left > 0) {
    if (cancels.get(jobId)) return
    const chunk = Math.min(step, left)
    await sleep(chunk)
    left -= chunk
  }
}

/**
 * 真正的发送入口：发送前逐条再跑一次策略（不信任前端预检），
 * 每成功一封立刻落库 + 记日志 + 加计数，崩溃后不会重发。
 */
export async function runSendJob(options: SendOptions): Promise<SendSummary> {
  const {
    db,
    settings,
    ids,
    jobId,
    onProgress,
    mailerFactory,
    sleep = defaultSleep,
    now = () => new Date(),
    random = Math.random,
  } = options

  cancels.set(jobId, false)

  const messages = getMessages(db, ids).filter((m) => ['pending', 'approved', 'failed'].includes(m.status))
  const summary: SendSummary = { jobId, sent: 0, failed: 0, blocked: 0, cancelled: false, message: '' }
  if (!messages.length) {
    summary.message = '没有可发送的草稿'
    cancels.delete(jobId)
    return summary
  }

  const smtp = settings.smtpCredentials()
  if (!smtp.host || !smtp.user || !smtp.password) {
    summary.message = 'SMTP 未配置完整（服务器/账号/授权码）'
    cancels.delete(jobId)
    return summary
  }

  const cache = buildCache(db, settings, now())
  const intervalBase = settings.send().intervalSeconds * 1000
  const mailer = mailerFactory ? mailerFactory() : createSmtpMailer(smtp)
  const fromDomain = domainOf(smtp.from || smtp.user) || 'localhost'

  try {
    for (let index = 0; index < messages.length; index += 1) {
      if (cancels.get(jobId)) {
        summary.cancelled = true
        break
      }
      const message = messages[index]
      const context = getSendContext(db, message.id)
      if (!context) {
        summary.blocked += 1
        continue
      }

      const fresh = buildCache(db, settings, now())
      cache.base.todaySent = fresh.base.todaySent
      cache.domainCounts.clear()
      const check = policyFor(db, cache, context)

      if (check.blockers.length) {
        summary.blocked += 1
        insertSendLog(db, {
          messageRowId: message.id,
          toEmail: message.toEmail,
          domain: domainOf(message.toEmail),
          status: 'blocked',
          errorCode: check.blockers[0].code,
          error: check.blockers.map((b) => b.message).join('；'),
          durationMs: 0,
          messageId: '',
        })
        onProgress?.({
          jobId,
          index: index + 1,
          total: messages.length,
          id: message.id,
          toEmail: message.toEmail,
          companyName: message.companyName,
          status: 'blocked',
          error: check.blockers.map((b) => b.message).join('；'),
          errorCode: check.blockers[0].code,
        })
        continue
      }

      const messageId = `<${randomUUID()}@${fromDomain}>`
      markSending(db, message.id)
      onProgress?.({
        jobId,
        index: index + 1,
        total: messages.length,
        id: message.id,
        toEmail: message.toEmail,
        companyName: message.companyName,
        status: 'sending',
      })

      const started = Date.now()
      try {
        const result = await mailer.send({
          to: message.toEmail,
          toName: message.toName,
          companyName: message.companyName,
          subject: message.subject,
          body: message.body,
          messageId,
        })
        markSent(db, message.id, result.messageId || messageId)
        if (message.contactId) touchContact(db, message.contactId)
        bumpCounter(db, localDateKey(now()), 'sent')
        insertSendLog(db, {
          messageRowId: message.id,
          toEmail: message.toEmail,
          domain: domainOf(message.toEmail),
          status: 'sent',
          errorCode: '',
          error: '',
          durationMs: Date.now() - started,
          messageId: result.messageId || messageId,
        })
        summary.sent += 1
        onProgress?.({
          jobId,
          index: index + 1,
          total: messages.length,
          id: message.id,
          toEmail: message.toEmail,
          companyName: message.companyName,
          status: 'sent',
        })
        logger.info('已发送', { to: message.toEmail, id: message.id })
      } catch (error) {
        const classified = classifySmtpError(error)
        markFailed(db, message.id, classified.message, classified.code)
        bumpCounter(db, localDateKey(now()), 'failed')
        insertSendLog(db, {
          messageRowId: message.id,
          toEmail: message.toEmail,
          domain: domainOf(message.toEmail),
          status: 'failed',
          errorCode: classified.code,
          error: classified.message,
          durationMs: Date.now() - started,
          messageId,
        })
        summary.failed += 1
        onProgress?.({
          jobId,
          index: index + 1,
          total: messages.length,
          id: message.id,
          toEmail: message.toEmail,
          companyName: message.companyName,
          status: 'failed',
          error: classified.message,
          errorCode: classified.code,
        })
        logger.warn('发送失败', { to: message.toEmail, code: classified.code, message: classified.message })
      }

      const hasNext = index < messages.length - 1
      if (hasNext && !cancels.get(jobId)) {
        const jitter = 0.8 + random() * 0.4
        await sleepCancellable(Math.round(intervalBase * jitter), jobId, sleep)
      }
    }
  } finally {
    mailer.close()
    cancels.delete(jobId)
  }

  summary.message = `成功 ${summary.sent} · 失败 ${summary.failed} · 拦截 ${summary.blocked}${summary.cancelled ? ' · 已取消' : ''}`
  return summary
}
