import type { PolicyIssue } from '../shared/types'
import { EMAIL_RE } from '../shared/constants'
import {
  domainOf,
  insideSendWindow,
  isTodoFilled,
  normalizeDomain,
  normalizeEmail,
} from '../shared/util'
import { hasTodo, unresolvedVars } from './render'

export interface PolicySender {
  name: string
  title: string
  company: string
  address: string
  phone: string
  email: string
}

export interface PolicyInput {
  subject: string
  body: string
  toEmail: string
  companyName: string
  firstName: string
  contact: { valid: boolean; matchType: string }
  companyDomain: string
}

export interface PolicyContext {
  sender: PolicySender
  dailyLimit: number
  domainLimit: number
  todaySent: number
  domainSentToday: number
  optoutEmails: Set<string>
  alreadySentEmail: boolean
  alreadySentCompany: boolean
  window: { windowStart: string; windowEnd: string; weekdaysOnly: boolean }
  now?: Date
}

export interface PolicyResult {
  blockers: PolicyIssue[]
  warnings: PolicyIssue[]
}

const SENDER_LABELS: Record<keyof PolicySender, string> = {
  name: '发件人姓名',
  title: '职务',
  company: '公司名',
  address: '公司地址',
  phone: '电话',
  email: '发件邮箱',
}

export function missingSenderFields(sender: PolicySender): string[] {
  const missing: string[] = []
  for (const key of Object.keys(SENDER_LABELS) as (keyof PolicySender)[]) {
    const value = String(sender[key] || '').trim()
    if (!value || hasTodo(value)) missing.push(SENDER_LABELS[key])
  }
  if (sender.email && !EMAIL_RE.test(sender.email)) missing.push('发件邮箱格式')
  return missing
}

/**
 * 五条红线在这里，不在 UI：
 * TODO_ 未填 / optout / 异域名 / 超单日上限 / 模板变量缺失。
 * 纯函数，方便单测，也方便发送前再跑一次。
 */
export function evaluatePolicy(input: PolicyInput, ctx: PolicyContext): PolicyResult {
  const blockers: PolicyIssue[] = []
  const warnings: PolicyIssue[] = []
  const email = normalizeEmail(input.toEmail)
  const targetDomain = normalizeDomain(input.companyDomain)

  if (!EMAIL_RE.test(email)) {
    blockers.push({ code: 'EMAIL_INVALID', message: `收件邮箱格式不合法：${input.toEmail || '(空)'}` })
  }

  if (isTodoFilled(input.subject) || isTodoFilled(input.body)) {
    blockers.push({ code: 'TODO_PLACEHOLDER', message: '主题或正文仍含 TODO_ 占位符，先补全发件人/联系人信息' })
  }

  const leftover = Array.from(
    new Set([...unresolvedVars(input.subject), ...unresolvedVars(input.body)]),
  )
  if (leftover.length) {
    blockers.push({
      code: 'TEMPLATE_VARS',
      message: `模板变量未解析：${leftover.map((v) => `{${v}}`).join('、')}`,
    })
  }
  if (!String(input.subject || '').trim()) {
    blockers.push({ code: 'TEMPLATE_VARS', message: '主题为空' })
  }
  if (!String(input.companyName || '').trim()) {
    blockers.push({ code: 'TEMPLATE_VARS', message: '公司名为空，渲染结果不完整' })
  }

  const missingSender = missingSenderFields(ctx.sender)
  if (missingSender.length) {
    blockers.push({
      code: 'SENDER_INCOMPLETE',
      message: `发件人信息不完整：缺少或未填 ${missingSender.join('、')}`,
    })
  }

  if (ctx.optoutEmails.has(email)) {
    blockers.push({ code: 'OPT_OUT', message: '该邮箱已退订，永久不再发送' })
  }
  if (!input.contact.valid) {
    blockers.push({ code: 'OPT_OUT', message: '该联系人地址已标记为不可用' })
  }

  if (!targetDomain) {
    blockers.push({ code: 'CROSS_DOMAIN', message: '公司没有可用域名，无法证明同域收件' })
  } else if (input.contact.matchType !== 'exact') {
    blockers.push({ code: 'CROSS_DOMAIN', message: '联系人不是本域名（match≠exact），异域名不发' })
  } else if (domainOf(email) !== targetDomain) {
    blockers.push({
      code: 'CROSS_DOMAIN',
      message: `收件域名 ${domainOf(email) || '(空)'} 与公司域名 ${targetDomain} 不一致`,
    })
  }

  if (ctx.alreadySentEmail) {
    blockers.push({ code: 'DUPLICATE_SEND', message: '该邮箱已有成功发送记录，不重复发送' })
  } else if (ctx.alreadySentCompany) {
    blockers.push({ code: 'DUPLICATE_SEND', message: '该公司已发过一封，一封一公司' })
  }

  if (ctx.todaySent >= ctx.dailyLimit) {
    blockers.push({
      code: 'DAILY_LIMIT',
      message: `今日已发 ${ctx.todaySent} 封，达到单日上限 ${ctx.dailyLimit} 封`,
    })
  }
  if (ctx.domainSentToday >= ctx.domainLimit) {
    blockers.push({
      code: 'DOMAIN_LIMIT',
      message: `该域名今日已发 ${ctx.domainSentToday} 封，达到单域上限 ${ctx.domainLimit} 封`,
    })
  }

  if (!insideSendWindow(ctx.window, ctx.now ?? new Date())) {
    warnings.push({
      code: 'OUTSIDE_WINDOW',
      message: `当前不在发送时段（${ctx.window.weekdaysOnly ? '工作日 ' : ''}${ctx.window.windowStart}–${ctx.window.windowEnd}）`,
    })
  }
  const remaining = Math.max(0, ctx.dailyLimit - ctx.todaySent)
  if (remaining > 0 && remaining <= 3) {
    warnings.push({ code: 'QUOTA_LOW', message: `今日只剩 ${remaining} 封额度` })
  }

  return { blockers, warnings }
}
