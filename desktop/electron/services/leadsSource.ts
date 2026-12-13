import fs from 'node:fs'
import path from 'node:path'
import type { Database } from '../db'
import { readCsvFile } from './csv'
import { normalizeEmail } from '../shared/util'

export interface LeadsFiles {
  buyers: string
  contacts: string
  drafts: string
  optout: string
  sends: string
}

export function resolveLeadsFiles(sourceDir: string): LeadsFiles {
  const validated = path.join(sourceDir, 'emails_validated.csv')
  const contacts = fs.existsSync(validated) ? validated : path.join(sourceDir, 'emails.csv')
  return {
    buyers: path.join(sourceDir, 'buyers.csv'),
    contacts,
    drafts: path.join(sourceDir, 'drafts.csv'),
    optout: path.join(sourceDir, 'optout.csv'),
    sends: path.join(sourceDir, 'sends.csv'),
  }
}

export interface StoredFileState {
  mtimeMs: number
  size: number
  rows: number
}

/** 记录每个文件的指纹，用于「有没有新数据」的提示；不参与导入判定。 */
export function collectFileState(sourceDir: string): Record<string, StoredFileState> {
  const files = resolveLeadsFiles(sourceDir)
  const out: Record<string, StoredFileState> = {}
  for (const [key, file] of Object.entries(files)) {
    try {
      const stat = fs.statSync(file)
      const table = readCsvFile(file)
      out[key] = { mtimeMs: stat.mtimeMs, size: stat.size, rows: table?.rows.length ?? 0 }
    } catch {
      /* 文件缺失时跳过 */
    }
  }
  return out
}

export function readStoredFileState(db: Database): Record<string, StoredFileState> {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'import.lastFiles'").get<{ value: string }>()
  if (!row?.value) return {}
  try {
    return JSON.parse(row.value) as Record<string, StoredFileState>
  } catch {
    return {}
  }
}

/** optout.csv 兼容两种格式：一行一个邮箱，或带 email 列的标准 CSV。 */
export function parseOptoutEmails(file: string): string[] {
  if (!fs.existsSync(file)) return []
  const parsed = readCsvFile(file)
  const emails = new Set<string>()
  if (parsed && parsed.headers.includes('email')) {
    for (const row of parsed.rows) emails.add(normalizeEmail(row.email))
  } else {
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    for (const line of text.split(/\r?\n/)) {
      const value = line.trim().replace(/^"|"$/g, '')
      if (value && value.includes('@')) emails.add(normalizeEmail(value))
    }
  }
  return [...emails].filter(Boolean)
}
