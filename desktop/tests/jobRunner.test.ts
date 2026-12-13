import { describe, expect, it } from 'vitest'
import { JobRunner } from '../electron/services/jobRunner'
import { listJobRuns, listSchedules, updateSchedule } from '../electron/repos/schedules'
import { getSchedule } from '../electron/repos/schedules'
import type { TaskHandler } from '../electron/services/tasks'
import { createTestDb } from './helpers'

describe('定时任务执行器', () => {
  it('连续失败 3 次后自动暂停并通知', async () => {
    const db = createTestDb()
    const schedule = listSchedules(db).find((item) => item.kind === 'report')!
    updateSchedule(db, schedule.id, { enabled: true })

    const notes: string[] = []
    const tasks: Record<'send' | 'report', TaskHandler> = {
      send: async () => ({ status: 'success', detail: 'ok' }),
      report: async () => {
        throw new Error('模拟失败')
      },
    }
    const runner = new JobRunner({
      db,
      tasks,
      emit: () => undefined,
      notify: (title, body) => notes.push(`${title}|${body}`),
      now: () => new Date('2026-12-07T18:30:00+08:00'),
    })

    await runner.runNow(schedule.id)
    await runner.runNow(schedule.id)
    expect(getSchedule(db, schedule.id)?.enabled).toBe(true)
    expect(getSchedule(db, schedule.id)?.failCount).toBe(2)

    await runner.runNow(schedule.id)
    const after = getSchedule(db, schedule.id)
    expect(after?.enabled).toBe(false)
    expect(after?.failCount).toBe(3)
    expect(notes[0]).toContain('定时任务已暂停')

    const runs = listJobRuns(db, schedule.id)
    expect(runs).toHaveLength(3)
    expect(runs.every((run) => run.status === 'failed')).toBe(true)
    runner.stop()
  })

  it('成功后失败计数清零', async () => {
    const db = createTestDb()
    const schedule = listSchedules(db).find((item) => item.kind === 'send')!
    updateSchedule(db, schedule.id, { enabled: true })
    let shouldFail = true
    const tasks: Record<'send' | 'report', TaskHandler> = {
      send: async () => {
        if (shouldFail) throw new Error('第一次失败')
        return { status: 'success', detail: '成功 1 · 失败 0 · 拦截 0' }
      },
      report: async () => ({ status: 'success', detail: 'ok' }),
    }
    const runner = new JobRunner({
      db,
      tasks,
      emit: () => undefined,
      notify: () => undefined,
      now: () => new Date('2026-12-07T10:00:00+08:00'),
    })
    await runner.runNow(schedule.id)
    expect(getSchedule(db, schedule.id)?.failCount).toBe(1)
    shouldFail = false
    await runner.runNow(schedule.id)
    expect(getSchedule(db, schedule.id)?.failCount).toBe(0)
    expect(getSchedule(db, schedule.id)?.lastStatus).toBe('success')
    runner.stop()
  })
})
