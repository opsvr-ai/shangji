import fs from 'node:fs'
import path from 'node:path'

type Level = 'debug' | 'info' | 'warn' | 'error'

let logDir = ''
let logFile = ''
let logDay = ''

export function maskEmail(email: string): string {
  const [user = '', domain = ''] = String(email || '').split('@')
  if (!domain) return email || ''
  const head = user.slice(0, 1) || '*'
  return `${head}***@${domain}`
}

export function initLogger(dir: string): void {
  logDir = dir
  try {
    fs.mkdirSync(dir, { recursive: true })
    pruneOldLogs(dir, 14)
    rotate()
  } catch {
    /* 日志目录不可写时静默降级到 console */
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function rotate(): void {
  const day = today()
  if (day === logDay && logFile) return
  logDay = day
  logFile = path.join(logDir, `app-${day}.log`)
}

function pruneOldLogs(dir: string, keepDays: number): void {
  const cutoff = Date.now() - keepDays * 24 * 3600 * 1000
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith('app-') || !name.endsWith('.log')) continue
    const full = path.join(dir, name)
    try {
      if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full)
    } catch {
      /* ignore */
    }
  }
}

function write(level: Level, message: string, meta?: Record<string, unknown>): void {
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}${
    meta && Object.keys(meta).length ? ` ${safeJson(meta)}` : ''
  }`
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
  if (!logDir) return
  try {
    rotate()
    fs.appendFileSync(logFile, line + '\n')
  } catch {
    /* ignore */
  }
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))
  } catch {
    return '"[unserializable]"'
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => write('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write('error', message, meta),
}
