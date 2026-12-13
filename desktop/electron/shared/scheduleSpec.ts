import type { CustomsTaskConfig, ScheduleSpec } from './types'

export const DEFAULT_SPEC: ScheduleSpec = {
  freq: 'daily',
  times: ['09:00'],
  weekday: 1,
  intervalMinutes: 60,
}

export const DEFAULT_CUSTOMS_CONFIG: CustomsTaskConfig = {
  hsCode: '29309020',
  countryCode: '',
  months: 12,
  maxBuyers: 5,
  autoSend: true,
  maxSends: 5,
}

export function normalizeCustomsConfig(input: unknown): CustomsTaskConfig {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<CustomsTaskConfig>
  const hsCode = String(raw.hsCode || DEFAULT_CUSTOMS_CONFIG.hsCode).replace(/\D/g, '')
  const countryCode = String(raw.countryCode || '').trim().toUpperCase()
  return {
    hsCode: hsCode.length >= 6 && hsCode.length <= 10 ? hsCode : DEFAULT_CUSTOMS_CONFIG.hsCode,
    countryCode: /^[A-Z]{2}$/.test(countryCode) ? countryCode : '',
    months: Math.min(24, Math.max(1, Math.round(Number(raw.months) || 12))),
    maxBuyers: Math.min(20, Math.max(1, Math.round(Number(raw.maxBuyers) || 5))),
    autoSend: raw.autoSend === undefined ? true : Boolean(raw.autoSend),
    maxSends: Math.min(10, Math.max(1, Math.round(Number(raw.maxSends) || 5))),
  }
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isValidTime(value: string): boolean {
  return TIME_RE.test(String(value || '').trim())
}

function normalizeTimes(input: unknown): string[] {
  const list = Array.isArray(input) ? input : []
  const times = list
    .map((value) => String(value || '').trim())
    .filter((value) => isValidTime(value))
  return Array.from(new Set(times)).sort()
}

/** 接受对象或 JSON 字符串；非法输入退回安全默认值。 */
export function normalizeSpec(input: unknown): ScheduleSpec {
  let raw: Partial<ScheduleSpec> | null = null
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input) as Partial<ScheduleSpec>
    } catch {
      raw = null
    }
  } else if (input && typeof input === 'object') {
    raw = input as Partial<ScheduleSpec>
  }
  if (!raw) return { ...DEFAULT_SPEC }

  const freq =
    raw.freq === 'weekdays' || raw.freq === 'weekly' || raw.freq === 'interval' ? raw.freq : 'daily'
  const times = normalizeTimes(raw.times)
  const weekday = Math.min(7, Math.max(1, Math.round(Number(raw.weekday) || 1)))
  const intervalMinutes = Math.min(1440, Math.max(1, Math.round(Number(raw.intervalMinutes) || 60)))

  return {
    freq,
    times: times.length ? times : ['09:00'],
    weekday,
    intervalMinutes,
    customs: raw.customs === undefined ? undefined : normalizeCustomsConfig(raw.customs),
  }
}

const WEEKDAY_LABEL = ['', '一', '二', '三', '四', '五', '六', '日']

export function describeSpec(specInput: unknown): string {
  const spec = normalizeSpec(specInput)
  if (spec.freq === 'interval') return `每 ${spec.intervalMinutes} 分钟`
  if (spec.freq === 'daily') return `每天 ${spec.times.join('、')}`
  if (spec.freq === 'weekdays') return `工作日 ${spec.times.join('、')}`
  return `每周${WEEKDAY_LABEL[spec.weekday]} ${spec.times.join('、')}`
}

/**
 * 下一次执行时间（严格晚于 after）。不补跑：永远只算未来。
 */
export function nextRunAfter(specInput: unknown, after: Date): Date | null {
  const spec = normalizeSpec(specInput)
  if (spec.freq === 'interval') {
    return new Date(after.getTime() + spec.intervalMinutes * 60_000)
  }

  const base = new Date(after)
  base.setSeconds(0, 0)
  for (let offset = 0; offset <= 8; offset += 1) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset)
    const jsDay = day.getDay()
    if (spec.freq === 'weekdays' && (jsDay === 0 || jsDay === 6)) continue
    if (spec.freq === 'weekly') {
      const targetJs = spec.weekday === 7 ? 0 : spec.weekday
      if (jsDay !== targetJs) continue
    }
    for (const time of spec.times) {
      const [hour, minute] = time.split(':').map(Number)
      const candidate = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0)
      if (candidate.getTime() > after.getTime()) return candidate
    }
  }
  return null
}

/** 休眠/关机唤醒后，超过 grace 的执行点按策略跳过，不补发。 */
export function isMisfire(plannedAt: Date, now: Date, graceSeconds: number): boolean {
  const grace = Math.max(0, Number(graceSeconds) || 0) * 1000
  return now.getTime() - plannedAt.getTime() > grace
}

export function formatScheduleSpec(specInput: unknown): string {
  return describeSpec(specInput)
}
