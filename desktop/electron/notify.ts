import { Notification } from 'electron'
import type { SyncNewItem } from './shared/types'
import { logger } from './logger'

export function notifyDesktop(title: string, body: string): void {
  if (!Notification.isSupported()) {
    logger.warn('系统通知不受支持，跳过')
    return
  }
  new Notification({ title, body, silent: false, timeoutType: 'default' }).show()
}

/**
 * 系统通知（Windows / macOS）：一条新回复弹一条；多条合并成一条摘要。
 * 点击后聚焦主窗口（走系统通知中心）。
 */
export function notifyNewInbound(items: SyncNewItem[], onOpen: () => void): void {
  if (!items.length) return
  if (!Notification.isSupported()) {
    logger.warn('系统通知不受支持，跳过')
    return
  }
  const first = items[0]
  const title =
    items.length === 1
      ? `新回复 · ${first.companyName || first.fromName || first.fromEmail}`
      : `${items.length} 条新回复`
  const body =
    items.length === 1
      ? `${first.subject}\n${first.fromEmail}`
      : items
          .slice(0, 3)
          .map((item) => `· ${(item.companyName || item.fromName || item.fromEmail).slice(0, 28)}：${item.subject.slice(0, 40)}`)
          .join('\n')

  const notification = new Notification({ title, body, silent: false, timeoutType: 'default' })
  notification.on('click', () => onOpen())
  notification.show()
}
