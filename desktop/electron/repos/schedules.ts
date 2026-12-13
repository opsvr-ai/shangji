import type { Database } from '../db'
import type { JobRunRow, ScheduleKind, ScheduleRow, ScheduleSpec } from '../shared/types'
import { normalizeSpec } from '../shared/scheduleSpec'

const SELECT = `
SELECT id, kind, name, spec, enabled, misfire_grace_seconds AS misfireGraceSeconds,
       last_run AS lastRun, next_run AS nextRun, last_status AS lastStatus,
       last_detail AS lastDetail, fail_count AS failCount, updated_at AS updatedAt
FROM schedules`

function mapRow(row: Record<string, unknown>): ScheduleRow {
  return {
    ...(row as unknown as ScheduleRow),
    spec: normalizeSpec(row.spec),
    enabled: Boolean(row.enabled),
    misfireGraceSeconds: Number(row.misfireGraceSeconds),
    failCount: Number(row.failCount),
  }
}

export function listSchedules(db: Database): ScheduleRow[] {
  return db.prepare(`${SELECT} ORDER BY id ASC`).all<Record<string, unknown>>().map(mapRow)
}

export function getSchedule(db: Database, id: number): ScheduleRow | undefined {
  const row = db.prepare(`${SELECT} WHERE id = ?`).get<Record<string, unknown>>(id)
  return row ? mapRow(row) : undefined
}

export interface SchedulePatch {
  name?: string
  spec?: ScheduleSpec | string
  enabled?: boolean
  misfireGraceSeconds?: number
}

export function updateSchedule(db: Database, id: number, patch: SchedulePatch): ScheduleRow | undefined {
  const sets: string[] = []
  const params: unknown[] = []
  if (patch.name !== undefined) {
    sets.push('name = ?')
    params.push(String(patch.name).trim().slice(0, 60) || '未命名任务')
  }
  if (patch.spec !== undefined) {
    sets.push('spec = ?')
    params.push(JSON.stringify(normalizeSpec(patch.spec)))
  }
  if (patch.enabled !== undefined) {
    sets.push('enabled = ?')
    params.push(patch.enabled ? 1 : 0)
  }
  if (patch.misfireGraceSeconds !== undefined) {
    sets.push('misfire_grace_seconds = ?')
    params.push(Math.min(3600, Math.max(0, Math.round(Number(patch.misfireGraceSeconds) || 0))))
  }
  if (!sets.length) return getSchedule(db, id)
  sets.push('updated_at = ?')
  params.push(new Date().toISOString(), id)
  db.prepare(`UPDATE schedules SET ${sets.join(', ')} WHERE id = ?`).run(...params)
  return getSchedule(db, id)
}

export function setScheduleEnabled(db: Database, id: number, enabled: boolean): ScheduleRow | undefined {
  return updateSchedule(db, id, { enabled })
}

export function setNextRun(db: Database, id: number, nextRun: string | null): void {
  db.prepare('UPDATE schedules SET next_run = ?, updated_at = ? WHERE id = ?').run(
    nextRun,
    new Date().toISOString(),
    id,
  )
}

export interface ScheduleResult {
  lastRun: string
  lastStatus: 'success' | 'failed' | 'skipped'
  lastDetail: string
  nextRun: string | null
  failCount: number
}

export function markScheduleResult(db: Database, id: number, result: ScheduleResult): void {
  db.prepare(
    `UPDATE schedules SET last_run = ?, last_status = ?, last_detail = ?, next_run = ?, fail_count = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    result.lastRun,
    result.lastStatus,
    result.lastDetail.slice(0, 500),
    result.nextRun,
    result.failCount,
    new Date().toISOString(),
    id,
  )
}

export function insertJobRun(
  db: Database,
  input: { scheduleId: number | null; kind: ScheduleKind | string; trigger: 'schedule' | 'manual'; startedAt: string },
): number {
  return db
    .prepare(
      `INSERT INTO job_runs (schedule_id, kind, trigger, started_at, status, detail, duration_ms)
       VALUES (?, ?, ?, ?, 'running', '', 0)`,
    )
    .run(input.scheduleId, input.kind, input.trigger, input.startedAt).lastInsertRowid
}

export function finishJobRun(
  db: Database,
  id: number,
  input: { status: 'success' | 'failed' | 'skipped'; detail: string; finishedAt: string; durationMs: number },
): void {
  db.prepare(
    `UPDATE job_runs SET status = ?, detail = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
  ).run(input.status, input.detail.slice(0, 1000), input.finishedAt, Math.max(0, Math.round(input.durationMs)), id)
}

export function listJobRuns(db: Database, scheduleId?: number, limit = 50): JobRunRow[] {
  const safeLimit = Math.min(200, Math.max(1, Math.round(limit) || 50))
  const rows = scheduleId
    ? db
        .prepare(
          `SELECT id, schedule_id AS scheduleId, kind, trigger, started_at AS startedAt, finished_at AS finishedAt,
                  status, detail, duration_ms AS durationMs
           FROM job_runs WHERE schedule_id = ? ORDER BY id DESC LIMIT ?`,
        )
        .all<JobRunRow>(scheduleId, safeLimit)
    : db
        .prepare(
          `SELECT id, schedule_id AS scheduleId, kind, trigger, started_at AS startedAt, finished_at AS finishedAt,
                  status, detail, duration_ms AS durationMs
           FROM job_runs ORDER BY id DESC LIMIT ?`,
        )
        .all<JobRunRow>(safeLimit)
  return rows
}
