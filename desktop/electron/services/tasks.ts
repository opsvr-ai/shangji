import fs from 'node:fs'
import path from 'node:path'
import type { Database } from '../db'
import type { ScheduleKind, ScheduleRow } from '../shared/types'
import { localDateKey, insideSendWindow } from '../shared/util'
import { todayCounter } from '../repos/messages'
import { runSendJob } from './sender'
import type { Mailer } from './mailer'
import type { SettingsService } from './settings'
import { dashboardStats } from './dashboard'
import { normalizeCustomsConfig } from '../shared/scheduleSpec'
import { runCustomsAutomation } from './customsAutomation'
import type { TradeAiService } from './tradeai'

export interface TaskResult {
  status: 'success' | 'skipped'
  detail: string
}

export interface TaskContext {
  db: Database
  settings: SettingsService
  dataDir: string
  emit: (channel: string, payload: unknown) => void
  notify: (title: string, body: string) => void
  mailerFactory?: () => Mailer
  now?: () => Date
  tradeAi?: TradeAiService
}

export type TaskHandler = (schedule: ScheduleRow) => Promise<TaskResult>

/** 定时发送：只发已通过的；在发送窗口内；用剩余日额度；其余交给红线逐条把关。 */
async function runSendTask(ctx: TaskContext): Promise<TaskResult> {
  const send = ctx.settings.send()
  const now = ctx.now ? ctx.now() : new Date()
  if (!insideSendWindow(send, now)) {
    return {
      status: 'skipped',
      detail: `不在发送时段（${send.weekdaysOnly ? '工作日 ' : ''}${send.windowStart}–${send.windowEnd}）`,
    }
  }
  const smtp = ctx.settings.smtpCredentials()
  if (!smtp.host || !smtp.user || !smtp.password) {
    return { status: 'skipped', detail: 'SMTP 未配置完整，跳过本次发送' }
  }

  const day = localDateKey(now)
  const counter = todayCounter(ctx.db, day)
  const remaining = Math.max(0, send.dailyLimit - counter.sent)
  if (remaining === 0) {
    return { status: 'skipped', detail: `今日额度已用完（${counter.sent}/${send.dailyLimit}）` }
  }

  const approved = ctx.db
    .prepare("SELECT id FROM messages WHERE status = 'approved' ORDER BY id ASC LIMIT ?")
    .all<{ id: number }>(remaining)
  if (!approved.length) {
    return { status: 'success', detail: `队列没有已通过的邮件（今日已发 ${counter.sent}/${send.dailyLimit}）` }
  }

  const summary = await runSendJob({
    db: ctx.db,
    settings: ctx.settings,
    ids: approved.map((row) => row.id),
    jobId: `schedule-${Date.now().toString(36)}`,
    onProgress: (progress) => ctx.emit('event:send-progress', progress),
    mailerFactory: ctx.mailerFactory,
  })
  if (summary.sent === 0 && summary.failed > 0) {
    throw new Error(`发送全部失败（${summary.failed} 封），检查 SMTP 配置或网络`)
  }
  return {
    status: 'success',
    detail: `${summary.message}（今日 ${counter.sent + summary.sent}/${send.dailyLimit}）`,
  }
}

/** 日报：写 `data/reports/report-YYYY-MM-DD.md`，并弹一条通知。 */
async function runReportTask(ctx: TaskContext): Promise<TaskResult> {
  const stats = dashboardStats(ctx.db, ctx.settings)
  const day = localDateKey()
  const lines = [
    `# 商机日报 ${day}`,
    '',
    `- 今日发送：${stats.sentToday} / ${stats.dailyLimit}`,
    `- 退信：${stats.bounces}　回复：${stats.replies}　未读：${stats.unread}`,
    `- 待审：${stats.pendingReview} 封　已通过待发：${stats.approvedQueue} 封`,
    `- 商机：${stats.companies} 家（有域名 ${stats.companiesWithDomain}）　退订：${stats.optouts}`,
    '',
    '## 漏斗',
    '',
    ...stats.funnel.map((step) => `- ${step.label}：${step.value}`),
    '',
    '> 由商机运营台自动生成。',
    '',
  ]
  const dir = path.join(ctx.dataDir, 'reports')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `report-${day}.md`)
  fs.writeFileSync(file, lines.join('\n'), 'utf8')
  ctx.notify(
    '每日日报已生成',
    `今日发送 ${stats.sentToday} 封，待审 ${stats.pendingReview} 封，未读回复 ${stats.unread} 条`,
  )
  return { status: 'success', detail: `已写入 ${file}` }
}

async function runCustomsTask(ctx: TaskContext, schedule: ScheduleRow): Promise<TaskResult> {
  const config = normalizeCustomsConfig(schedule.spec.customs)
  if (!ctx.tradeAi) return { status: 'skipped', detail: '海关客户端未初始化' }
  const loggedIn = await ctx.tradeAi.status()
  if (!loggedIn.loggedIn) {
    return { status: 'skipped', detail: '易查云未登录，先到「海关数据」登录' }
  }
  const result = await runCustomsAutomation(
    {
      db: ctx.db,
      settings: ctx.settings,
      tradeAi: ctx.tradeAi,
      now: ctx.now,
      mailerFactory: ctx.mailerFactory,
    },
    {
      hsCode: config.hsCode,
      countryCode: config.countryCode,
      months: config.months,
      maxBuyers: config.maxBuyers,
      autoSend: config.autoSend,
      maxSends: config.maxSends,
    },
  )
  ctx.notify('海关自动获客完成', result.detail)
  return { status: 'success', detail: result.detail }
}

export function createTaskHandlers(ctx: TaskContext): Record<ScheduleKind, TaskHandler> {
  return {
    send: () => runSendTask(ctx),
    report: () => runReportTask(ctx),
    customs: (schedule) => runCustomsTask(ctx, schedule),
  }
}
