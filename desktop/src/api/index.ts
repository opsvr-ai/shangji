import type {
  ApiResult,
  AppInfo,
  CompanyFacets,
  CompanyFilters,
  CompanyListRow,
  ConnectionTestResult,
  ContactAddResult,
  CustomsAuthStatus,
  CustomsAccountInput,
  CustomsBuyerRow,
  CustomsImportResult,
  CustomsQueryInput,
  CustomsQueryResult,
  CustomsRunRow,
  ContactCreateInput,
  ContactPatch,
  ContactRow,
  EmailCandidate,
  FindEmailsResult,
  DashboardDrill,
  DashboardStats,
  DrillDimension,
  GenerateResult,
  ImportPolicy,
  ImportPreview,
  InboxFilters,
  InboundRow,
  JobRunRow,
  LeadsDoctor,
  MigrationReport,
  MigrationStatus,
  MessageFilters,
  MessageRow,
  Paged,
  PrecheckResult,
  PipelineEnableResult,
  ScheduleOverview,
  ScheduleSpec,
  SendProgressItem,
  SendSummary,
  SettingsPayload,
  SyncResult,
  SyncState,
  SystemInfo,
  TemplateRow,
  TemplateValidation,
} from '@shared/types'
import { mockApi } from './mock'

export interface WindowApi {
  app: {
    info(): Promise<ApiResult<AppInfo>>
    systemInfo(): Promise<ApiResult<SystemInfo>>
    openDataDir(): Promise<ApiResult<boolean>>
    setTheme(theme: 'light' | 'dark'): Promise<ApiResult<string>>
    setAutoStart(enabled: boolean): Promise<ApiResult<{ enabled: boolean; effective: boolean }>>
  }
  schedules: {
    list(): Promise<ApiResult<ScheduleOverview>>
    save(payload: { id: number; name?: string; spec?: ScheduleSpec; enabled?: boolean; misfireGraceSeconds?: number }): Promise<ApiResult<ScheduleOverview>>
    run(id: number): Promise<ApiResult<{ run: JobRunRow; overview: ScheduleOverview }>>
    enablePipeline(): Promise<ApiResult<PipelineEnableResult>>
    history(payload?: { scheduleId?: number; limit?: number }): Promise<ApiResult<JobRunRow[]>>
  }
  settings: {
    get(): Promise<ApiResult<SettingsPayload>>
    save(patch: unknown): Promise<ApiResult<SettingsPayload>>
    testSmtp(input: unknown): Promise<ApiResult<ConnectionTestResult>>
    testImap(input: unknown): Promise<ApiResult<ConnectionTestResult>>
    testSend(input: unknown): Promise<ApiResult<{ ok: boolean; detail: string }>>
  }
  migration: {
    status(): Promise<ApiResult<MigrationStatus>>
    run(input: unknown): Promise<ApiResult<MigrationReport>>
  }
  customs: {
    status(): Promise<ApiResult<CustomsAuthStatus>>
    login(): Promise<ApiResult<boolean>>
    saveAccount(input: CustomsAccountInput): Promise<ApiResult<CustomsAuthStatus>>
    autoLogin(): Promise<ApiResult<CustomsAuthStatus>>
    forgetAccount(): Promise<ApiResult<CustomsAuthStatus>>
    logout(): Promise<ApiResult<CustomsAuthStatus>>
    query(input: CustomsQueryInput): Promise<ApiResult<CustomsQueryResult>>
    import(input: { query: CustomsQueryInput; rows: CustomsBuyerRow[] }): Promise<ApiResult<CustomsImportResult>>
    history(): Promise<ApiResult<CustomsRunRow[]>>
  }
  leads: {
    findEmails(input: { companyId: number; useSearch?: boolean }): Promise<ApiResult<FindEmailsResult>>
    scan(input?: { sourceDir?: string }): Promise<ApiResult<ImportPreview>>
    import(input: { sourceDir?: string; policy?: ImportPolicy }): Promise<ApiResult<MigrationReport>>
    doctor(input?: { sourceDir?: string }): Promise<ApiResult<LeadsDoctor>>
    chooseDir(): Promise<ApiResult<string | null>>
  }
  dashboard: {
    stats(): Promise<ApiResult<DashboardStats>>
    drill(input: { dimension: DrillDimension; key: string; limit?: number }): Promise<ApiResult<DashboardDrill>>
  }
  contacts: {
    add(companyId: number, input: ContactCreateInput): Promise<ApiResult<ContactRow>>
    addMany(companyId: number, inputs: ContactCreateInput[]): Promise<ApiResult<ContactAddResult>>
    update(id: number, patch: ContactPatch): Promise<ApiResult<ContactRow>>
  }
  companies: {
    list(filters: CompanyFilters): Promise<ApiResult<Paged<CompanyListRow>>>
    facets(): Promise<ApiResult<CompanyFacets>>
    create(patch: unknown): Promise<ApiResult<CompanyListRow>>
    get(id: number): Promise<ApiResult<CompanyListRow | undefined>>
    update(id: number, patch: unknown): Promise<ApiResult<CompanyListRow>>
    exclude(id: number): Promise<ApiResult<CompanyListRow>>
    contacts(id: number): Promise<ApiResult<ContactRow[]>>
  }
  templates: {
    list(): Promise<ApiResult<TemplateRow[]>>
    preview(draft: unknown): Promise<ApiResult<{ subject: string; body: string; validation: TemplateValidation }>>
    save(patch: unknown): Promise<ApiResult<{ template: TemplateRow; validation: TemplateValidation }>>
    create(input: unknown): Promise<ApiResult<{ template: TemplateRow; validation: TemplateValidation }>>
    activate(id: number): Promise<ApiResult<{ template: TemplateRow; templates: TemplateRow[] }>>
    testSend(input: unknown): Promise<ApiResult<{ ok: boolean; detail: string }>>
  }
  messages: {
    list(filters: MessageFilters): Promise<ApiResult<{ rows: MessageRow[]; total: number }>>
    counts(): Promise<ApiResult<Record<string, number>>>
    get(id: number): Promise<ApiResult<MessageRow | undefined>>
    update(id: number, patch: unknown): Promise<ApiResult<MessageRow>>
    approve(id: number): Promise<ApiResult<MessageRow>>
    approveMany(ids: number[]): Promise<ApiResult<{ count: number }>>
    reject(id: number): Promise<ApiResult<MessageRow>>
    generate(): Promise<ApiResult<GenerateResult>>
    rerender(ids: number[]): Promise<ApiResult<{ updated: number; skipped: { id: number; company: string; reason: string }[] }>>
    precheck(ids: number[]): Promise<ApiResult<PrecheckResult>>
    send(input: { ids: number[]; confirmWarnings?: boolean }): Promise<ApiResult<{ jobId: string; total: number }>>
    cancel(jobId: string): Promise<ApiResult<boolean>>
  }
  inbox: {
    list(filters: InboxFilters): Promise<ApiResult<{ rows: InboundRow[]; total: number }>>
    get(id: number): Promise<ApiResult<InboundRow | undefined>>
    markRead(id: number, read: boolean): Promise<ApiResult<number>>
    markAllRead(): Promise<ApiResult<{ changed: number }>>
    unread(): Promise<ApiResult<number>>
    counts(): Promise<ApiResult<Record<string, number>>>
    optout(email: string, contactId?: number): Promise<ApiResult<{ ok: boolean }>>
    sync(): Promise<ApiResult<SyncResult | SyncState>>
  }
  events: {
    onSendProgress(cb: (payload: SendProgressItem) => void): () => void
    onSendDone(cb: (payload: SendSummary) => void): () => void
    onInboxNew(cb: (payload: unknown) => void): () => void
    onUnread(cb: (payload: number) => void): () => void
    onSyncState(cb: (payload: SyncState) => void): () => void
    onScheduleChanged(cb: (payload: { scheduleId: number; status: string; detail: string }) => void): () => void
  }
}

declare global {
  interface Window {
    api?: WindowApi
  }
}

export const usingMockApi = typeof window !== 'undefined' && !window.api

export const api: WindowApi = window.api ?? mockApi

export async function unwrap<T>(promise: Promise<ApiResult<T>>): Promise<T> {
  const result = await promise
  if (!result || !result.ok) throw new Error(result?.error || '调用失败')
  return result.data as T
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
