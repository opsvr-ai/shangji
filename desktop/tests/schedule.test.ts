import { describe, expect, it } from 'vitest'
import { describeSpec, isMisfire, nextRunAfter, normalizeSpec } from '../electron/shared/scheduleSpec'

const at = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute, 0, 0)

describe('定时表达式', () => {
  it('每天：当天未到就今天，已过就明天', () => {
    const spec = { freq: 'daily' as const, times: ['10:00'], weekday: 1, intervalMinutes: 60 }
    expect(nextRunAfter(spec, at(12, 7, 9))?.getDate()).toBe(7)
    expect(nextRunAfter(spec, at(12, 7, 9))?.getHours()).toBe(10)
    expect(nextRunAfter(spec, at(12, 7, 11))?.getDate()).toBe(8)
  })

  it('工作日：周六跳到周一', () => {
    const spec = { freq: 'weekdays' as const, times: ['10:00'], weekday: 1, intervalMinutes: 60 }
    const saturday = at(12, 12, 9)
    expect(saturday.getDay()).toBe(6)
    const next = nextRunAfter(spec, saturday)
    expect(next?.getDay()).toBe(1)
    expect(next?.getDate()).toBe(14)
    expect(next?.getHours()).toBe(10)
  })

  it('每周：只在指定星期触发', () => {
    const spec = { freq: 'weekly' as const, times: ['10:00'], weekday: 3, intervalMinutes: 60 }
    const next = nextRunAfter(spec, at(12, 7, 9))
    expect(next?.getDay()).toBe(3)
    expect(next?.getDate()).toBe(9)
  })

  it('间隔：严格按分钟数往后', () => {
    const next = nextRunAfter(
      { freq: 'interval', times: [], weekday: 1, intervalMinutes: 5 },
      at(12, 7, 10),
    )
    expect(next?.getHours()).toBe(10)
    expect(next?.getMinutes()).toBe(5)
  })

  it('错过宽限判断', () => {
    const planned = at(12, 7, 10, 0)
    expect(isMisfire(planned, new Date(planned.getTime() + 30_000), 60)).toBe(false)
    expect(isMisfire(planned, new Date(planned.getTime() + 120_000), 60)).toBe(true)
  })

  it('非法输入退回安全默认值', () => {
    const spec = normalizeSpec({ freq: 'nope', times: ['25:00', '10:00', '10:00'], weekday: 99 })
    expect(spec.freq).toBe('daily')
    expect(spec.times).toEqual(['10:00'])
    expect(spec.weekday).toBe(7)
    expect(normalizeSpec('不是 JSON').freq).toBe('daily')
  })

  it('海关任务配置会被归一化保留', () => {
    const spec = normalizeSpec({
      freq: 'weekdays',
      times: ['09:30'],
      customs: { hsCode: '29309020', countryCode: 'pe', months: 99, maxBuyers: 99, autoSend: true, maxSends: 99 },
    })
    expect(spec.customs).toEqual({
      hsCode: '29309020',
      countryCode: 'PE',
      months: 24,
      maxBuyers: 20,
      autoSend: true,
      maxSends: 10,
    })
  })

  it('中文描述', () => {
    expect(describeSpec({ freq: 'weekdays', times: ['10:00', '14:00'] })).toBe('工作日 10:00、14:00')
    expect(describeSpec({ freq: 'daily', times: ['18:30'] })).toBe('每天 18:30')
    expect(describeSpec({ freq: 'weekly', times: ['08:30'], weekday: 1 })).toBe('每周一 08:30')
    expect(describeSpec({ freq: 'interval', intervalMinutes: 5 })).toBe('每 5 分钟')
  })
})
