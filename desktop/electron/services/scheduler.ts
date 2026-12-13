import { logger } from '../logger'
import type { SyncResult, SyncState } from '../shared/types'

export type { SyncState }

interface SchedulerOptions {
  intervalMinutes: () => number
  enabled: () => boolean
  run: () => Promise<SyncResult>
  onState: (state: SyncState) => void
}

/**
 * 收件箱轮询（P1 最小调度）。
 * 固定间隔、运行中不重入、启动不补跑——错过就等下一个整点间隔。
 */
export class InboxScheduler {
  private timer: NodeJS.Timeout | null = null
  private state: SyncState = { running: false, lastRun: '', detail: '', ok: null }

  constructor(private readonly options: SchedulerOptions) {}

  start(): void {
    this.stop()
    if (!this.options.enabled()) return
    const minutes = Math.max(1, this.options.intervalMinutes())
    this.timer = setInterval(() => {
      void this.trigger()
    }, minutes * 60_000)
    logger.info('收件箱轮询已启动', { minutes })
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  reschedule(): void {
    this.start()
  }

  getState(): SyncState {
    return this.state
  }

  async trigger(): Promise<SyncResult | null> {
    if (this.state.running) return null
    this.state = { ...this.state, running: true }
    this.options.onState(this.state)
    try {
      const result = await this.options.run()
      this.state = {
        running: false,
        ok: result.ok,
        lastRun: result.finishedAt,
        detail: result.detail,
      }
      return result
    } catch (error) {
      this.state = {
        running: false,
        ok: false,
        lastRun: new Date().toISOString(),
        detail: (error as Error).message,
      }
      logger.warn('收信轮询异常', { message: (error as Error).message })
      return null
    } finally {
      this.options.onState(this.state)
    }
  }
}
