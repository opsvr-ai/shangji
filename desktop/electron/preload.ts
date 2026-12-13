import { contextBridge, ipcRenderer } from 'electron'

type ApiResult<T> = { ok: boolean; data?: T; error?: string }

const invoke = <T>(channel: string, payload?: unknown): Promise<ApiResult<T>> =>
  ipcRenderer.invoke(channel, payload) as Promise<ApiResult<T>>

function subscribe<T>(channel: string) {
  return (callback: (payload: T) => void): (() => void) => {
    const listener = (_event: unknown, payload: T) => callback(payload)
    ipcRenderer.on(channel, listener as never)
    return () => {
      ipcRenderer.removeListener(channel, listener as never)
    }
  }
}

const api = {
  app: {
    info: () => invoke('app:info'),
    systemInfo: () => invoke('app:system-info'),
    openDataDir: () => invoke('app:open-data-dir'),
    setTheme: (theme: 'light' | 'dark') => invoke('app:set-theme', theme),
    setAutoStart: (enabled: boolean) => invoke('app:set-autostart', enabled),
  },
  schedules: {
    list: () => invoke('schedules:list'),
    save: (payload: unknown) => invoke('schedules:save', payload),
    run: (id: number) => invoke('schedules:run', id),
    enablePipeline: () => invoke('schedules:enablePipeline'),
    history: (payload: unknown) => invoke('schedules:history', payload),
  },
  settings: {
    get: () => invoke('settings:get'),
    save: (patch: unknown) => invoke('settings:save', patch),
    testSmtp: (input: unknown) => invoke('settings:test-smtp', input),
    testImap: (input: unknown) => invoke('settings:test-imap', input),
    testSend: (input: unknown) => invoke('settings:test-send', input),
  },
  migration: {
    status: () => invoke('migration:status'),
    run: (input: unknown) => invoke('migration:run', input),
  },
  customs: {
    status: () => invoke('customs:status'),
    login: () => invoke('customs:login'),
    saveAccount: (input: unknown) => invoke('customs:save-account', input),
    autoLogin: () => invoke('customs:auto-login'),
    forgetAccount: () => invoke('customs:forget-account'),
    logout: () => invoke('customs:logout'),
    query: (input: unknown) => invoke('customs:query', input),
    import: (payload: unknown) => invoke('customs:import', payload),
    history: () => invoke('customs:history'),
  },
  leads: {
    findEmails: (payload: unknown) => invoke('leads:findEmails', payload),
    scan: (input: unknown) => invoke('leads:scan', input),
    import: (input: unknown) => invoke('leads:import', input),
    doctor: (input: unknown) => invoke('leads:doctor', input),
    chooseDir: () => invoke('leads:choose-dir'),
  },
  dashboard: {
    stats: () => invoke('dashboard:stats'),
    drill: (payload: unknown) => invoke('dashboard:drill', payload),
  },
  companies: {
    list: (filters: unknown) => invoke('companies:list', filters),
    facets: () => invoke('companies:facets'),
    create: (patch: unknown) => invoke('companies:create', patch),
    get: (id: number) => invoke('companies:get', id),
    update: (id: number, patch: unknown) => invoke('companies:update', { id, patch }),
    exclude: (id: number) => invoke('companies:exclude', id),
    contacts: (id: number) => invoke('companies:contacts', id),
  },
  contacts: {
    add: (companyId: number, input: unknown) => invoke('contacts:add', { companyId, input }),
    addMany: (companyId: number, inputs: unknown) => invoke('contacts:addMany', { companyId, inputs }),
    update: (id: number, patch: unknown) => invoke('contacts:update', { id, patch }),
  },
  templates: {
    list: () => invoke('templates:list'),
    preview: (draft: unknown) => invoke('templates:preview', draft),
    save: (patch: unknown) => invoke('templates:save', patch),
    create: (input: unknown) => invoke('templates:create', input),
    activate: (id: number) => invoke('templates:activate', id),
    testSend: (input: unknown) => invoke('templates:test-send', input),
  },
  messages: {
    list: (filters: unknown) => invoke('messages:list', filters),
    counts: () => invoke('messages:counts'),
    get: (id: number) => invoke('messages:get', id),
    update: (id: number, patch: unknown) => invoke('messages:update', { id, patch }),
    approve: (id: number) => invoke('messages:approve', id),
    approveMany: (ids: number[]) => invoke('messages:approve-many', ids),
    reject: (id: number) => invoke('messages:reject', id),
    generate: () => invoke('messages:generate'),
    rerender: (ids: number[]) => invoke('messages:rerender', ids),
    precheck: (ids: number[]) => invoke('messages:precheck', ids),
    send: (input: unknown) => invoke('messages:send', input),
    cancel: (jobId: string) => invoke('messages:cancel', jobId),
  },
  inbox: {
    list: (filters: unknown) => invoke('inbox:list', filters),
    get: (id: number) => invoke('inbox:get', id),
    markRead: (id: number, read: boolean) => invoke('inbox:mark-read', { id, read }),
    markAllRead: () => invoke('inbox:mark-all-read'),
    unread: () => invoke('inbox:unread'),
    counts: () => invoke('inbox:counts'),
    optout: (email: string, contactId?: number) => invoke('inbox:optout', { email, contactId }),
    sync: () => invoke('inbox:sync'),
  },
  events: {
    onSendProgress: subscribe('event:send-progress'),
    onSendDone: subscribe('event:send-done'),
    onInboxNew: subscribe('event:inbox-new'),
    onUnread: subscribe('event:unread'),
    onSyncState: subscribe('event:sync-state'),
    onScheduleChanged: subscribe('event:schedule-changed'),
  },
}

contextBridge.exposeInMainWorld('api', api)
