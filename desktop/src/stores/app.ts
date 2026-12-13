import { defineStore } from 'pinia'
import type { AppInfo, SyncState } from '@shared/types'
import { api, errorText, unwrap } from '@/api'

type Theme = 'light' | 'dark'

export const useAppStore = defineStore('app', {
  state: () => ({
    info: null as AppInfo | null,
    unread: 0,
    sync: null as SyncState | null,
    theme: 'light' as Theme,
    booted: false,
    syncing: false,
  }),
  getters: {
    tierLabel: () => '平衡档',
    senderReady: (state) => state.info?.senderConfigured ?? false,
  },
  actions: {
    async bootstrap(): Promise<void> {
      try {
        const settings = await unwrap(api.settings.get())
        this.applyTheme(settings.ui.theme)
      } catch {
        /* 首次运行还没设置时忽略 */
      }
      try {
        await this.refreshInfo()
      } finally {
        this.booted = true
      }
    },
    async refreshInfo(): Promise<void> {
      try {
        const info = await unwrap(api.app.info())
        this.info = info
        this.unread = info.unread
      } catch (error) {
        console.warn('加载应用信息失败', errorText(error))
      }
    },
    applyTheme(theme: Theme): void {
      this.theme = theme
      document.documentElement.classList.toggle('dark', theme === 'dark')
    },
    async toggleTheme(): Promise<void> {
      const next: Theme = this.theme === 'dark' ? 'light' : 'dark'
      this.applyTheme(next)
      try {
        await api.app.setTheme(next)
      } catch {
        /* 主题落库失败不影响使用 */
      }
    },
    setUnread(value: number): void {
      this.unread = value
      if (this.info) this.info.unread = value
    },
    setSync(state: SyncState): void {
      this.sync = state
    },
    async syncNow(): Promise<void> {
      if (this.syncing) return
      this.syncing = true
      try {
        const payload = await unwrap(api.inbox.sync())
        if (payload && 'ok' in payload && payload.ok === false) {
          throw new Error(('detail' in payload && String(payload.detail)) || '同步失败')
        }
      } finally {
        this.syncing = false
      }
    },
  },
})
