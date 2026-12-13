import type { Database } from '../db'
import type { Segment, TemplateCreateInput, TemplateRow } from '../shared/types'

const SELECT = `
SELECT id, name, segment, subject, body, enabled, is_active AS isActive, version, updated_at AS updatedAt
FROM templates`

function map(row: Record<string, unknown>): TemplateRow {
  return {
    ...(row as unknown as TemplateRow),
    enabled: Boolean(row.enabled),
    isActive: Boolean(row.isActive),
  }
}

export function listTemplates(db: Database): TemplateRow[] {
  return db
    .prepare(`${SELECT} ORDER BY is_active DESC, id ASC`)
    .all<Record<string, unknown>>()
    .map(map)
}

export function getTemplate(db: Database, id: number): TemplateRow | undefined {
  const row = db.prepare(`${SELECT} WHERE id = ?`).get<Record<string, unknown>>(id)
  return row ? map(row) : undefined
}

/**
 * 每个分段当前只有一条启用中的“使用中”模板；备用模板不会被生成器选中。
 * 使用中模板被停用时，该分段会停止生成，而不是偷偷回退到备用模板。
 */
export function getTemplateBySegment(db: Database, segment: Segment): TemplateRow | undefined {
  const row = db
    .prepare(`${SELECT} WHERE segment = ? ORDER BY is_active DESC, id ASC LIMIT 1`)
    .get<Record<string, unknown>>(segment)
  return row ? map(row) : undefined
}

export interface TemplatePatch {
  name?: string
  subject?: string
  body?: string
  enabled?: boolean
}

export function updateTemplate(db: Database, id: number, patch: TemplatePatch): TemplateRow | undefined {
  const sets: string[] = []
  const params: unknown[] = []
  if (patch.name !== undefined) {
    sets.push('name = ?')
    params.push(patch.name)
  }
  if (patch.subject !== undefined) {
    sets.push('subject = ?')
    params.push(patch.subject)
  }
  if (patch.body !== undefined) {
    sets.push('body = ?')
    params.push(patch.body)
  }
  if (patch.enabled !== undefined) {
    sets.push('enabled = ?')
    params.push(patch.enabled ? 1 : 0)
  }
  if (!sets.length) return getTemplate(db, id)
  sets.push('version = version + 1', 'updated_at = ?')
  params.push(new Date().toISOString(), id)
  db.prepare(`UPDATE templates SET ${sets.join(', ')} WHERE id = ?`).run(...params)
  return getTemplate(db, id)
}

export function createTemplate(db: Database, input: TemplateCreateInput): TemplateRow {
  const now = new Date().toISOString()
  const active = Boolean(input.active)
  db.exec('BEGIN IMMEDIATE')
  try {
    if (active) {
      db.prepare('UPDATE templates SET is_active = 0 WHERE segment = ?').run(input.segment)
    }
    const info = db
      .prepare(
        `INSERT INTO templates (name, segment, subject, body, enabled, is_active, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        input.name.trim(),
        input.segment,
        input.subject,
        input.body,
        input.enabled === false ? 0 : 1,
        active ? 1 : 0,
        now,
        now,
      )
    db.exec('COMMIT')
    return getTemplate(db, Number(info.lastInsertRowid))!
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function activateTemplate(db: Database, id: number): TemplateRow | undefined {
  const current = getTemplate(db, id)
  if (!current) return undefined
  const now = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('UPDATE templates SET is_active = 0 WHERE segment = ?').run(current.segment)
    db.prepare('UPDATE templates SET is_active = 1, version = version + 1, updated_at = ? WHERE id = ?').run(now, id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getTemplate(db, id)
}
