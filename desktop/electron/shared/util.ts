export function nowIso(): string {
  return new Date().toISOString()
}

export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function localTimeKey(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase()
}

export function domainOf(email: string): string {
  const at = String(email || '').lastIndexOf('@')
  return at < 0 ? '' : String(email).slice(at + 1).trim().toLowerCase()
}

export function normalizeDomain(domain: string): string {
  return String(domain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '')
}

export function sameDomain(email: string, domain: string): boolean {
  const target = normalizeDomain(domain)
  if (!target) return false
  return domainOf(email) === target
}

export function isTodoFilled(text: string): boolean {
  return /TODO_/i.test(String(text || ''))
}

/** 判断当前时刻是否处于发送时间窗 */
export function insideSendWindow(
  settings: { windowStart: string; windowEnd: string; weekdaysOnly: boolean },
  now: Date = new Date(),
): boolean {
  const weekday = now.getDay()
  if (settings.weekdaysOnly && (weekday === 0 || weekday === 6)) return false
  const current = localTimeKey(now)
  const start = settings.windowStart || '00:00'
  const end = settings.windowEnd || '23:59'
  if (start <= end) return current >= start && current <= end
  return current >= start || current <= end
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export function truncate(text: string, max: number): string {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`
}

export function toBool(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true'
}
