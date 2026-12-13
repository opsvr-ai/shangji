import { Menu, Tray, nativeImage } from 'electron'
import { renderIconPx, renderTemplatePx } from './services/icon'
import { APP_NAME } from './shared/constants'
import { usesTemplateTray } from './shared/platform'

interface TrayOptions {
  onOpen: () => void
  onSync: () => void
  onQuit: () => void
}

export class AppTray {
  private tray: Tray | null = null
  private unread = 0

  constructor(private readonly options: TrayOptions) {}

  init(unread: number): void {
    this.unread = unread
    this.tray = new Tray(this.buildImage(unread))
    this.tray.setToolTip(this.tooltip(unread))
    // macOS 上设置 context menu 后左键会直接展开菜单，不再抢 click 事件
    if (process.platform !== 'darwin') {
      this.tray.on('click', () => this.options.onOpen())
      this.tray.on('double-click', () => this.options.onOpen())
    }
    this.refreshMenu()
  }

  update(unread: number): void {
    this.unread = unread
    if (!this.tray) return
    this.tray.setImage(this.buildImage(unread))
    this.tray.setToolTip(this.tooltip(unread))
    this.refreshMenu()
  }

  destroy(): void {
    this.tray?.destroy()
    this.tray = null
  }

  private buildImage(unread: number) {
    if (usesTemplateTray(process.platform)) {
      const image = nativeImage.createFromBuffer(renderTemplatePx(32, unread > 0), { scaleFactor: 2 })
      image.setTemplateImage(true)
      return image
    }
    return nativeImage.createFromBuffer(renderIconPx(32, unread > 0))
  }

  private tooltip(unread: number): string {
    return unread > 0 ? `${APP_NAME} — ${unread} 条未读` : APP_NAME
  }

  private refreshMenu(): void {
    if (!this.tray) return
    const menu = Menu.buildFromTemplate([
      { label: '打开商机运营台', click: () => this.options.onOpen() },
      { label: '同步收件箱', click: () => this.options.onSync() },
      { type: 'separator' },
      { label: this.unread > 0 ? `未读回复：${this.unread} 条` : '没有未读回复', enabled: false },
      { type: 'separator' },
      { label: '退出', click: () => this.options.onQuit() },
    ])
    this.tray.setContextMenu(menu)
  }
}
