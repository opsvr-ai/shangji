import { DatabaseSync } from 'node:sqlite'

export interface RunResult {
  changes: number
  lastInsertRowid: number
}

export interface Statement {
  run(...params: unknown[]): RunResult
  get<T = Record<string, unknown>>(...params: unknown[]): T | undefined
  all<T = Record<string, unknown>>(...params: unknown[]): T[]
}

export interface Database {
  exec(sql: string): void
  prepare(sql: string): Statement
  close(): void
}

function toParam(value: unknown): unknown {
  if (value === undefined) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  return value
}

function fromRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(row)) {
    const value = row[key]
    out[key] = typeof value === 'bigint' ? Number(value) : value
  }
  return out as T
}

/**
 * 打开 SQLite（WAL）。用 node:sqlite（Electron 内置），避免原生编译依赖。
 * 只有这一层知道驱动细节，换 better-sqlite3 只需要改这里。
 */
export function openDb(file: string): Database {
  const raw = new DatabaseSync(file)
  raw.exec('PRAGMA journal_mode = WAL')
  raw.exec('PRAGMA synchronous = NORMAL')
  raw.exec('PRAGMA foreign_keys = ON')
  raw.exec('PRAGMA busy_timeout = 5000')

  const cache = new Map<string, Statement>()

  const prepare = (sql: string): Statement => {
    const hit = cache.get(sql)
    if (hit) return hit
    const stmt = raw.prepare(sql)
    const wrapped: Statement = {
      run: (...params: unknown[]) => {
        const result = stmt.run(...(params.map(toParam) as never[]))
        return {
          changes: Number(result.changes),
          lastInsertRowid: Number(result.lastInsertRowid),
        }
      },
      get: (...params: unknown[]) => {
        const row = stmt.get(...(params.map(toParam) as never[]))
        return row ? fromRow(row as Record<string, unknown>) : undefined
      },
      all: (...params: unknown[]) => {
        const rows = stmt.all(...(params.map(toParam) as never[]))
        return rows.map((r) => fromRow(r as Record<string, unknown>))
      },
    }
    cache.set(sql, wrapped)
    return wrapped
  }

  return {
    exec: (sql: string) => raw.exec(sql),
    prepare,
    close: () => raw.close(),
  }
}
