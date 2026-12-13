import type { Database } from '../db'
import type { JobRunRow, ScheduleKind, ScheduleRow } from '../shared/types'
import { logger } from '../logger'
import {
  finishJobRun,
  getSchedule,
  insertJobRun,
  listSchedules,
  markScheduleResult,
  setNextRun,
  setScheduleEnabled,
} from '../repos/schedules'
import { isMisfire, nextRunAfter } from '../shared/scheduleSpec'
import type { TaskHandler } from './tasks'

export interface JobRunnerDeps {
  db: Database
  tasks: Record<ScheduleKind, TaskHandler>
  emit: (channel: string, payload: unknown) => void
  notify: (title: string, body: string) => void
  now?: () => Date
}

/**
 * 进程内定时器。规则：
 * - 只算未来，启动/唤醒后不补跑；
 * - 单任务不重入（max_instances=1）；
 * - 超过 misfire grace 的执行点直接记 skipped；
 * - 连续失败 3 次暂停任务并通知。
 */
export class JobRunner {
  private timers = new Map<number, NodeJS.Timeout>()
  private running = new Set<number>()

  constructor(private readonly deps: JobRunnerDeps) {}

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date()
  }

  start(): void {
    this.stop()
    for (const schedule of listSchedules(this.deps.db)) {
      if (schedule.enabled) {
        this.arm(schedule)
      } else {
        this.clearTimer(schedule.id)
        setNextRun(this.deps.db, schedule.id, null)
      }
    }
  }

  stop(): void {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
  }

  reschedule(): void {
    this.start()
  }

  async runNow(id: number): Promise<JobRunRow> {
    const schedule = getSchedule(this.deps.db, id)
    if (!schedule) throw new Error('定时任务不存在')
    if (this.running.has(id)) throw new Error('任务正在运行，稍后再试')
    this.clearTimer(id)
    return this.execute(schedule, this.now(), 'manual')
  }

  private clearTimer(id: number): void {
    const timer = this.timers.get(id)
    if (timer) clearTimeout(timer)
    this.timers.delete(id)
  }

  private arm(schedule: ScheduleRow): void {
    this.clearTimer(schedule.id)
    if (!schedule.enabled) {
      setNextRun(this.deps.db, schedule.id, null)
      return
    }
    const now = this.now()
    const next = nextRunAfter(schedule.spec, now)
    if (!next) {
      setNextRun(this.deps.db, schedule.id, null)
      return
    }
    setNextRun(this.deps.db, schedule.id, next.toISOString())
    const delay = Math.max(1000, next.getTime() - now.getTime())
    const timer = setTimeout(() => {
      this.timers.delete(schedule.id)
      void this.fire(schedule.id, next)
    }, delay)
    this.timers.set(schedule.id, timer)
  }

  private async fire(id: number, plannedAt: Date): Promise<void> {
    const schedule = getSchedule(this.deps.db, id)
    if (!schedule || !schedule.enabled) return

    if (this.running.has(id)) {
      this.recordSkip(schedule, '上一次任务还在运行，本次跳过')
      return
    }
    if (isMisfire(plannedAt, this.now(), schedule.misfireGraceSeconds)) {
      this.recordSkip(
        schedule,
        `错过执行点（计划 ${plannedAt.toLocaleString('zh-CN', { hour12: false })}），按策略跳过不补发`,
      )
      return
    }
    await this.execute(schedule, plannedAt, 'schedule')
  }

  private recordSkip(schedule: ScheduleRow, detail: string): void {
    const now = this.now()
    const runId = insertJobRun(this.deps.db, {
      scheduleId: schedule.id,
      kind: schedule.kind,
      trigger: 'schedule',
      startedAt: now.toISOString(),
    })
    finishJobRun(this.deps.db, runId, {
      status: 'skipped',
      detail,
      finishedAt: now.toISOString(),
      durationMs: 0,
    })
    const next = schedule.enabled ? nextRunAfter(schedule.spec, now) : null
    markScheduleResult(this.deps.db, schedule.id, {
      lastRun: now.toISOString(),
      lastStatus: 'skipped',
      lastDetail: detail,
      nextRun: next ? next.toISOString() : null,
      failCount: schedule.failCount,
    })
    this.deps.emit('event:schedule-changed', { scheduleId: schedule.id, status: 'skipped', detail })
    const updated = getSchedule(this.deps.db, schedule.id)
    if (updated?.enabled) this.arm(updated)
  }

  private async execute(
    schedule: ScheduleRow,
    plannedAt: Date,
    trigger: 'schedule' | 'manual',
  ): Promise<JobRunRow> {
    const id = schedule.id
    this.running.add(id)
    const started = this.now()
    const runId = insertJobRun(this.deps.db, {
      scheduleId: id,
      kind: schedule.kind,
      trigger,
      startedAt: started.toISOString(),
    })
    this.deps.emit('event:schedule-changed', { scheduleId: id, status: 'running', detail: '' })

    let status: 'success' | 'failed' | 'skipped' = 'success'
    let detail = ''
    try {
      const handler = this.deps.tasks[schedule.kind]
      if (!handler) throw new Error(`不支持的任务类型：${schedule.kind}`)
      const result = await handler(schedule)
      status = result.status
      detail = result.detail
    } catch (error) {
      status = 'failed'
      detail = error instanceof Error ? error.message : String(error)
      logger.warn('定时任务失败', { id, kind: schedule.kind, detail })
    }

    const finished = this.now()
    const durationMs = finished.getTime() - started.getTime()
    finishJobRun(this.deps.db, runId, {
      status,
      detail,
      finishedAt: finished.toISOString(),
      durationMs,
    })

    const current = getSchedule(this.deps.db, id) ?? schedule
    const failCount =
      status === 'failed' ? current.failCount + 1 : status === 'success' ? 0 : current.failCount
    let enabled = current.enabled
    if (status === 'failed' && failCount >= 3 && enabled) {
      setScheduleEnabled(this.deps.db, id, false)
      enabled = false
      this.deps.notify(
        '定时任务已暂停',
        `「${current.name}」连续失败 ${failCount} 次，已自动暂停。最后一次错误：${detail}`,
      )
    }
    const next = enabled ? nextRunAfter(current.spec, finished) : null
    markScheduleResult(this.deps.db, id, {
      lastRun: finished.toISOString(),
      lastStatus: status,
      lastDetail: detail,
      nextRun: next ? next.toISOString() : null,
      failCount,
    })
    this.running.delete(id)

    const updated = getSchedule(this.deps.db, id)
    if (updated?.enabled) this.arm(updated)
    else this.clearTimer(id)

    this.deps.emit('event:schedule-changed', { scheduleId: id, status, detail })
    return {
      id: runId,
      scheduleId: id,
      kind: schedule.kind,
      trigger,
      startedAt: started.toISOString(),
      finishedAt: finished.toISOString(),
      status,
      detail,
      durationMs,
    }
  }
}
