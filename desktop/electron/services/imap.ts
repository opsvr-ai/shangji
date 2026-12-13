import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import type { Database } from '../db'
import type { ConnectionTestResult, ImapTestInput, SyncResult } from '../shared/types'
import { normalizeEmail, truncate } from '../shared/util'
import { classifyMessage } from './classify'
import {
  contactByEmail,
  insertInbound,
  insertOptout,
  messageByMessageId,
  setContactValid,
} from '../repos/inbox'
import { bumpCounter } from '../repos/messages'
import { localDateKey } from '../shared/util'
import { logger } from '../logger'
import type { SettingsService } from './settings'

interface ImapCreds {
  host: string
  port: number
  security: 'ssl' | 'starttls'
  user: string
  password: string
}

function createClient(creds: ImapCreds): ImapFlow {
  return new ImapFlow({
    host: creds.host,
    port: creds.port,
    secure: creds.security === 'ssl',
    auth: { user: creds.user, pass: creds.password },
    logger: false,
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 60000,
  } as never)
}

/** IMAP 连接测试：连上 + 列出邮箱目录，不改任何邮件状态。 */
export async function testImapConnection(input: ImapTestInput): Promise<ConnectionTestResult> {
  const started = Date.now()
  if (!input.host || !input.user) {
    return { ok: false, detail: 'IMAP 服务器或账号为空', latencyMs: 0, hint: '先填服务器地址和邮箱账号' }
  }
  const client = createClient({
    host: input.host,
    port: input.port || 993,
    security: input.security || 'ssl',
    user: input.user,
    password: input.password || '',
  })
  try {
    await client.connect()
    const mailboxes = await client.list()
    return {
      ok: true,
      detail: `已连接 ${input.host}:${input.port || 993}，${mailboxes.length} 个邮箱目录（INBOX 可用）`,
      latencyMs: Date.now() - started,
    }
  } catch (error) {
    const message = (error as Error).message || String(error)
    const hint = /auth|login|password|credential/i.test(message)
      ? '企业邮通常要的是「客户端授权码」，不是网页登录密码'
      : undefined
    return { ok: false, detail: message, latencyMs: Date.now() - started, hint }
  } finally {
    try {
      await client.logout()
    } catch {
      /* ignore */
    }
  }
}

function stripHtml(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 增量收信：只拉 UID 大于上次同步的邮件（首次拉最近 30 天），单次上限 200 封。
 * 分类规则内置；reply 匹配不到已发名单的不入库。
 */
export async function syncInbox(
  db: Database,
  settings: SettingsService,
): Promise<SyncResult> {
  const startedAt = new Date().toISOString()
  const result: SyncResult = {
    ok: false,
    fetched: 0,
    added: 0,
    replies: 0,
    bounces: 0,
    unsubscribes: 0,
    auto: 0,
    detail: '',
    finishedAt: startedAt,
    newItems: [],
  }
  const creds = settings.imapCredentials()
  if (!creds.host || !creds.user || !creds.password) {
    result.detail = 'IMAP 未配置完整（服务器/账号/授权码）'
    return result
  }

  const lastUid = settings.getInt('inbox.lastUid', 0)
  const client = createClient(creds)
  let lock: { release: () => void } | undefined
  try {
    await client.connect()
    lock = await client.getMailboxLock('INBOX')
    const uids = lastUid > 0
      ? (await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })) || []
      : (await client.search({ since: new Date(Date.now() - 30 * 24 * 3600 * 1000) }, { uid: true })) || []
    const picked = uids.slice(-200)
    result.fetched = picked.length

    let maxUid = lastUid
    for await (const message of client.fetch(picked, { envelope: true, source: true }, { uid: true })) {
      maxUid = Math.max(maxUid, message.uid)
      if (!message.source) continue
      try {
        const parsed = await simpleParser(message.source as Buffer)
        const fromAddress = parsed.from?.value?.[0]
        const fromEmail = normalizeEmail(fromAddress?.address || '')
        if (!fromEmail) continue
        const fromName = String(fromAddress?.name || '').trim()
        const subject = String(parsed.subject || '').trim()
        const text = String(parsed.text || stripHtml(String(parsed.html || '')) || '')
        const snippet = truncate(text, 400)
        const body = text.slice(0, 4000)
        const category = classifyMessage(fromEmail, subject, body)
        const messageId = String(parsed.messageId || '').trim() || `nomsgid-${message.uid}`
        const references = Array.isArray(parsed.references)
          ? parsed.references
          : parsed.references
            ? [parsed.references]
            : []
        const replyToId = String(parsed.inReplyTo || references[references.length - 1] || '').trim()
        const matchedMessage = replyToId ? messageByMessageId(db, replyToId) : undefined
        const matchedContact = contactByEmail(db, fromEmail)
        const companyId = matchedMessage?.companyId ?? matchedContact?.companyId ?? null
        const contactId = matchedMessage?.contactId ?? matchedContact?.id ?? null

        if (category === 'reply' && !matchedContact && !matchedMessage) continue

        const inserted = insertInbound(db, {
          remoteUid: String(message.uid),
          messageId,
          fromEmail,
          fromName,
          subject,
          snippet,
          body,
          category,
          receivedAt: parsed.date ? new Date(parsed.date).toISOString() : new Date().toISOString(),
          contactId,
          companyId,
          replyToMessageRowId: matchedMessage?.id ?? null,
        })
        if (!inserted) continue
        result.added += 1
        if (category === 'reply') {
          result.replies += 1
          result.newItems.push({
            id: 0,
            subject: subject || '(无主题)',
            fromEmail,
            fromName,
            companyName: '',
          })
        } else if (category === 'bounce') {
          result.bounces += 1
          if (contactId) setContactValid(db, contactId, false)
          bumpCounter(db, localDateKey(), 'bounced')
        } else if (category === 'unsubscribe') {
          result.unsubscribes += 1
          insertOptout(db, fromEmail, '邮件中提出退订', 'inbound')
          if (contactId) setContactValid(db, contactId, false)
        } else {
          result.auto += 1
        }
      } catch (error) {
        logger.warn('解析邮件失败', { uid: message.uid, message: (error as Error).message })
      }
    }

    settings.set('inbox.lastUid', maxUid)
    settings.set('inbox.lastSyncAt', new Date().toISOString())
    result.ok = true
    result.detail = `扫描 ${result.fetched} 封，新增 ${result.added}（回复 ${result.replies} / 退信 ${result.bounces} / 退订 ${result.unsubscribes}）`
  } catch (error) {
    result.detail = (error as Error).message || String(error)
    logger.warn('收信失败', { message: result.detail })
  } finally {
    try {
      lock?.release()
    } catch {
      /* ignore */
    }
    try {
      await client.logout()
    } catch {
      /* ignore */
    }
    result.finishedAt = new Date().toISOString()
  }
  return result
}
