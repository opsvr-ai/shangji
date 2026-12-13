import type { Database } from '../db'
import type { CustomsTaskConfig, ScheduleSpec, SenderSettings } from '../shared/types'
import type { SettingsService } from './settings'
import { listSchedules, updateSchedule } from '../repos/schedules'
import { normalizeCustomsConfig, normalizeSpec } from '../shared/scheduleSpec'
import { missingSenderFields } from './policy'

export interface PipelineBlocker {
  code: 'sender' | 'smtp' | 'imap' | 'customs' | 'templates'
  title: string
  detail: string
  to: string
}

export interface PipelineCheckInput {
  sender: SenderSettings
  smtpReady: boolean
  imapReady: boolean
  customsLoggedIn: boolean
  activeTemplates: number
}

/**
 * 一键流水线的前置条件。只检查“缺了就跑不起来”的配置：
 * 发件人、SMTP、IMAP、易查云登录、至少一套启用中的使用中模板。
 */
export function pipelineBlockers(input: PipelineCheckInput): PipelineBlocker[] {
  const blockers: PipelineBlocker[] = []
  const missing = missingSenderFields(input.sender)
  if (missing.length) {
    blockers.push({
      code: 'sender',
      title: '发件人信息未填全',
      detail: `缺少：${missing.join('、')}`,
      to: '/settings',
    })
  }
  if (!input.smtpReady) {
    blockers.push({
      code: 'smtp',
      title: 'SMTP 未配置',
      detail: '自动发送必须先配置 SMTP 并测试连接',
      to: '/settings',
    })
  }
  if (!input.imapReady) {
    blockers.push({
      code: 'imap',
      title: 'IMAP 未配置',
      detail: '自动收回复必须先配置 IMAP',
      to: '/settings',
    })
  }
  if (!input.customsLoggedIn) {
    blockers.push({
      code: 'customs',
      title: '易查云未登录',
      detail: '找客户和挖邮箱需要先登录易查云',
      to: '/customs',
    })
  }
  if (input.activeTemplates <= 0) {
    blockers.push({
      code: 'templates',
      title: '没有启用中的模板',
      detail: '至少启用一套「使用中」模板，生成器才有内容可用',
      to: '/templates',
    })
  }
  return blockers
}

/**
 * 把现有三类任务配置成流水线：
 * - 海关自动获客：开启自动发送，保留已有 HS/频率/数量，只补齐安全默认值
 * - 工作日自动发信：开启
 * - 收件箱轮询：开启并设为 5 分钟
 */
export function applyPipeline(db: Database, settings: SettingsService): void {
  const schedules = listSchedules(db)
  const customs = schedules.find((item) => item.kind === 'customs')
  const send = schedules.find((item) => item.kind === 'send')
  if (!customs || !send) throw new Error('内置任务缺失，请重启应用后重试')

  const customsSpec = normalizeSpec(customs.spec)
  const current: CustomsTaskConfig = normalizeCustomsConfig(customsSpec.customs)
  const nextCustoms: CustomsTaskConfig = {
    ...current,
    autoSend: true,
    maxBuyers: Math.max(1, current.maxBuyers),
    maxSends: Math.max(1, current.maxSends),
  }
  const nextCustomsSpec: ScheduleSpec = { ...customsSpec, customs: nextCustoms }
  updateSchedule(db, customs.id, { enabled: true, spec: nextCustomsSpec })

  const sendSpec = normalizeSpec(send.spec)
  updateSchedule(db, send.id, { enabled: true, spec: sendSpec })

  settings.update({ inbox: { autoSync: true, syncIntervalMinutes: 5 } })
}
