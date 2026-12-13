import nodemailer, { type Transporter } from 'nodemailer'
import { logger } from '../logger'

export interface SmtpConfig {
  host: string
  port: number
  security: 'ssl' | 'starttls'
  user: string
  password: string
  from: string
  fromName: string
}

export function createTransport(config: SmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.security === 'ssl',
    requireTLS: config.security === 'starttls',
    auth: config.user ? { user: config.user, pass: config.password } : undefined,
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 60000,
    tls: { servername: config.host, minVersion: 'TLSv1.2' },
  })
}

export async function verifySmtp(config: SmtpConfig): Promise<{ ok: boolean; detail: string; latencyMs: number }> {
  const started = Date.now()
  const transport = createTransport(config)
  try {
    await transport.verify()
    return {
      ok: true,
      detail: `已连接 ${config.host}:${config.port}，登录成功（${config.user || '未提供账号'}）`,
      latencyMs: Date.now() - started,
    }
  } catch (error) {
    logger.warn('SMTP 连接测试失败', { host: config.host, message: (error as Error).message })
    return { ok: false, detail: (error as Error).message, latencyMs: Date.now() - started }
  } finally {
    transport.close()
  }
}

export interface OutgoingMail {
  to: string
  toName: string
  companyName: string
  subject: string
  body: string
  messageId: string
}

export interface Mailer {
  send(mail: OutgoingMail): Promise<{ messageId: string }>
  close(): void
}

export function createSmtpMailer(config: SmtpConfig): Mailer {
  const transport = createTransport(config)
  return {
    async send(mail: OutgoingMail) {
      await transport.sendMail(buildMessage(config, mail))
      return { messageId: mail.messageId }
    },
    close: () => transport.close(),
  }
}

export function buildMessage(config: SmtpConfig, mail: OutgoingMail) {
  const from = config.fromName
    ? { name: config.fromName, address: config.from || config.user }
    : config.from || config.user
  return {
    from,
    to: mail.toName ? { name: mail.toName, address: mail.to } : mail.to,
    subject: mail.subject,
    text: mail.body,
    messageId: mail.messageId,
    replyTo: config.from || config.user,
    date: new Date(),
    headers: {
      'List-Unsubscribe': `<mailto:${config.from || config.user}?subject=unsubscribe>`,
      'X-LEADOPS-Company': mail.companyName,
    },
  }
}

/** nodemailer 错误 → 可展示的分类码 */
export function classifySmtpError(error: unknown): { code: string; message: string } {
  const err = error as { code?: string; responseCode?: number; message?: string; response?: string }
  const message = err?.response || err?.message || String(error)
  const responseCode = Number(err?.responseCode || 0)
  if (err?.code === 'EAUTH') return { code: 'smtp:auth', message }
  if (err?.code === 'ECONNECTION' || err?.code === 'ETIMEDOUT' || err?.code === 'ESOCKET' || err?.code === 'EDNS') {
    return { code: 'smtp:connection', message }
  }
  if (responseCode >= 500) return { code: 'smtp:rejected', message }
  if (responseCode >= 400) return { code: 'smtp:temporary', message }
  if (err?.code === 'EENVELOPE') return { code: 'smtp:envelope', message }
  return { code: 'smtp:unknown', message }
}
