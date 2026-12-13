import type { CompanyStatus, InboundCategory, MessageStatus, Segment } from './constants'

export type { CompanyStatus, InboundCategory, MessageStatus, Segment }

export type AutomationTier = 'conservative' | 'balanced' | 'aggressive'

export interface ApiResult<T = unknown> {
  ok: boolean
  data?: T
  error?: string
}

export interface AppInfo {
  version: string
  dataDir: string
  dbPath: string
  tier: AutomationTier
  unread: number
  todaySent: number
  dailyLimit: number
  migrationDone: boolean
  senderConfigured: boolean
  smtpConfigured: boolean
  imapConfigured: boolean
}

export interface ContactRow {
  id: number
  companyId: number
  name: string
  title: string
  email: string
  emailDomain: string
  matchType: string
  priority: number
  hasProcTitle: boolean
  mxOk: boolean | null
  mxHost: string
  kind: string
  linkedin: string
  valid: boolean
  lastContactedAt: string | null
}

export interface ContactCreateInput {
  email: string
  name?: string
  title?: string
  priority?: number
  kind?: string
  linkedin?: string
  mxOk?: boolean | null
  mxHost?: string
  source?: string
}

export interface ContactPatch {
  name?: string
  title?: string
  priority?: number
  linkedin?: string
  valid?: boolean
}

export type CustomsAuthMode = 'account' | 'session' | 'none'

export interface CustomsAuthStatus {
  loggedIn: boolean
  checkedAt: string
  /** account=用已保存账号自动登录；session=手动登录窗的会话；none=未登录 */
  mode: CustomsAuthMode
  /** 已保存的易查云账号（不含密码）；没保存就是空串 */
  user: string
  /** 账号密码是否已保存 */
  accountConfigured: boolean
  /** 是否启用「用保存的账号自动登录」 */
  autoLogin: boolean
  /** 自动登录失败原因，成功时为空 */
  error?: string
  /** accessToken 过期时间（ISO），解析不出就不返回 */
  expiresAt?: string
}

export interface CustomsAccountInput {
  user: string
  password: string
}

export interface CustomsAccountSettings {
  user: string
  passwordConfigured: boolean
  autoLogin: boolean
}

export interface CustomsQueryInput {
  hsCode: string
  countryCode?: string
  dateFrom: string
  dateTo: string
  limit?: number
}

export interface CustomsBuyerRow {
  merchantId: string
  name: string
  country: string
  count: number
  amountUsd: number
  lastDate: string
}

export interface CustomsQueryResult {
  total: number
  rows: CustomsBuyerRow[]
  warnings: string[]
  query: CustomsQueryInput
  source: 'merchant' | 'trade'
}

export interface CustomsImportResult {
  runId: number
  inserted: number
  updated: number
  skipped: number
  errors: string[]
}

export interface CustomsRunRow {
  id: number
  hsCode: string
  countryCode: string
  dateFrom: string
  dateTo: string
  dataType: string
  total: number
  fetched: number
  inserted: number
  updated: number
  skipped: number
  status: string
  error: string
  createdAt: string
}

export interface ContactAddResult {
  added: number
  skipped: number
  errors: string[]
  contacts: ContactRow[]
}

export interface EmailCandidate {
  email: string
  domain: string
  mxOk: boolean
  mxHost: string
  score: number
  reasons: string[]
  sourceUrl: string
  snippet: string
  alreadyExists: boolean
  suggestedPriority: number
}

export interface FindEmailsResult {
  companyId: number
  domain: string
  pagesScanned: number
  candidates: EmailCandidate[]
  warnings: string[]
}

export interface CompanyListRow {
  id: number
  code: string
  name: string
  country: string
  nature: string
  tier: string
  tickets: number | null
  amountUsd: number | null
  lastDate: string | null
  productDesc: string
  domain: string
  domainConfidence: string
  status: CompanyStatus | string
  notes: string
  contactCount: number
  priority1: number
  lastSentAt: string | null
}

export interface CompanyFilters {
  q?: string
  status?: string
  country?: string
  nature?: string
  hasDomain?: 'yes' | 'no' | ''
  onlyWithContacts?: boolean
  page?: number
  pageSize?: number
  sort?: 'name' | 'country' | 'tickets' | 'amountUsd' | 'lastDate' | 'contacts'
  order?: 'asc' | 'desc'
}

export interface Paged<T> {
  rows: T[]
  total: number
}

export interface CompanyFacets {
  countries: string[]
  natures: string[]
  statuses: { value: string; count: number }[]
  total: number
}

export interface TemplateRow {
  id: number
  name: string
  segment: Segment
  subject: string
  body: string
  enabled: boolean
  isActive: boolean
  version: number
  updatedAt: string
}

export interface TemplateCreateInput {
  name: string
  segment: Segment
  subject: string
  body: string
  enabled?: boolean
  active?: boolean
}

export interface TemplateValidation {
  ok: boolean
  errors: string[]
  warnings: string[]
  unresolved: string[]
  previewSubject: string
  previewBody: string
}

export interface MessageRow {
  id: number
  draftCode: string
  companyId: number | null
  contactId: number | null
  segment: Segment
  toEmail: string
  toName: string
  toTitle: string
  companyName: string
  country: string
  subject: string
  body: string
  status: MessageStatus | string
  error: string
  errorCode: string
  approvedAt: string | null
  sentAt: string | null
  createdAt: string
}

export interface MessageFilters {
  status?: string
  q?: string
  page?: number
  pageSize?: number
}

export interface GenerateResult {
  created: number
  autoApproved: number
  pending: number
  messageIds: number[]
  skipped: { email: string; company: string; reason: string }[]
}

export interface PolicyIssue {
  code: string
  message: string
}

export interface PrecheckItem {
  id: number
  toEmail: string
  companyName: string
  subject: string
  status: string
  blockers: PolicyIssue[]
  warnings: PolicyIssue[]
}

export interface PrecheckSummary {
  total: number
  sendable: number
  blocked: number
  warned: number
  todaySent: number
  dailyLimit: number
  remaining: number
}

export interface PrecheckResult {
  items: PrecheckItem[]
  summary: PrecheckSummary
}

export interface SendProgressItem {
  jobId: string
  index: number
  total: number
  id: number
  toEmail: string
  companyName: string
  status: 'sending' | 'sent' | 'failed' | 'blocked'
  error?: string
  errorCode?: string
}

export interface SendSummary {
  jobId: string
  sent: number
  failed: number
  blocked: number
  cancelled: boolean
  message: string
}

export interface InboundRow {
  id: number
  messageId: string
  fromEmail: string
  fromName: string
  subject: string
  snippet: string
  body: string
  category: InboundCategory | string
  receivedAt: string
  isRead: boolean
  contactId: number | null
  companyId: number | null
  companyName: string
  contactName: string
}

export interface InboxFilters {
  category?: string
  unreadOnly?: boolean
  q?: string
  page?: number
  pageSize?: number
}

export interface SyncNewItem {
  id: number
  subject: string
  fromEmail: string
  fromName: string
  companyName: string
}

export interface SyncState {
  running: boolean
  lastRun: string
  detail: string
  ok: boolean | null
}

export type ScheduleKind = 'send' | 'report' | 'customs'
export type ScheduleFrequency = 'daily' | 'weekdays' | 'weekly' | 'interval'

export interface CustomsTaskConfig {
  hsCode: string
  countryCode: string
  months: number
  maxBuyers: number
  autoSend: boolean
  maxSends: number
}

export interface ScheduleSpec {
  freq: ScheduleFrequency
  times: string[]
  weekday: number
  intervalMinutes: number
  customs?: CustomsTaskConfig
}

export interface ScheduleRow {
  id: number
  kind: ScheduleKind
  name: string
  spec: ScheduleSpec
  enabled: boolean
  misfireGraceSeconds: number
  lastRun: string | null
  nextRun: string | null
  lastStatus: string
  lastDetail: string
  failCount: number
  updatedAt: string
}

export interface JobRunRow {
  id: number
  scheduleId: number | null
  kind: string
  trigger: string
  startedAt: string
  finishedAt: string | null
  status: string
  detail: string
  durationMs: number
}

export interface ScheduleOverview {
  schedules: ScheduleRow[]
  sync: {
    enabled: boolean
    intervalMinutes: number
    lastRun: string
    detail: string
    ok: boolean | null
  }
  autoStart: boolean
  autoStartEffective: boolean
}

export interface PipelineBlocker {
  code: 'sender' | 'smtp' | 'imap' | 'customs' | 'templates'
  title: string
  detail: string
  to: string
}

export interface PipelineEnableResult {
  ok: boolean
  blockers: PipelineBlocker[]
  overview: ScheduleOverview
}

export interface SyncResult {
  ok: boolean
  fetched: number
  added: number
  replies: number
  bounces: number
  unsubscribes: number
  auto: number
  detail: string
  finishedAt: string
  newItems: SyncNewItem[]
}

export interface DashboardBreakdownRow {
  key: string
  companies: number
  contacts: number
  sent: number
  replies: number
  bounces: number
  replyRate: number
  bounceRate: number
}

export interface DashboardSendStatus {
  pending: number
  approved: number
  sending: number
  sent: number
  failed: number
  skipped: number
}

export interface DashboardTrendPoint {
  day: string
  sent: number
  replies: number
  bounces: number
  failed: number
}

export interface DashboardHealth {
  sent30: number
  replies30: number
  bounces30: number
  failed30: number
  replyRate: number
  bounceRate: number
}

export interface DashboardFailure {
  code: string
  count: number
}

export type DrillDimension = 'country' | 'nature'

export interface DrillCompanyRow {
  id: number
  name: string
  country: string
  nature: string
  contacts: number
  sent: number
  replies: number
  lastSent: string | null
}

export interface DrillMessageRow {
  id: number
  companyName: string
  toEmail: string
  status: string
  subject: string
  createdAt: string
  sentAt: string | null
  errorCode: string
}

export interface DashboardDrill {
  dimension: DrillDimension
  key: string
  totals: { companies: number; sent: number; replies: number; bounces: number; replyRate: number; bounceRate: number }
  companies: DrillCompanyRow[]
  messages: DrillMessageRow[]
}

export interface DashboardStats {
  companies: number
  companiesWithDomain: number
  companiesExcluded: number
  contacts: number
  priority1: number
  sentTotal: number
  sentToday: number
  dailyLimit: number
  pendingReview: number
  approvedQueue: number
  unread: number
  replies: number
  bounces: number
  optouts: number
  trend: DashboardTrendPoint[]
  recentInbound: InboundRow[]
  funnel: { label: string; value: number }[]
  health: DashboardHealth
  sendStatus: DashboardSendStatus
  countries: DashboardBreakdownRow[]
  natures: DashboardBreakdownRow[]
  failures: DashboardFailure[]
}

export interface SenderSettings {
  name: string
  title: string
  company: string
  address: string
  phone: string
  email: string
}

export interface MailAccountSettings {
  host: string
  port: number
  security: 'ssl' | 'starttls'
  user: string
  from: string
  fromName: string
}

export interface ImapAccountSettings {
  host: string
  port: number
  security: 'ssl' | 'starttls'
  user: string
}

export interface SendSettings {
  dailyLimit: number
  domainLimit: number
  intervalSeconds: number
  windowStart: string
  windowEnd: string
  weekdaysOnly: boolean
}

export interface InboxSettings {
  autoSync: boolean
  syncIntervalMinutes: number
  notify: boolean
}

export interface SettingsPayload {
  sender: SenderSettings
  smtp: MailAccountSettings & { passwordConfigured: boolean }
  imap: ImapAccountSettings & { passwordConfigured: boolean }
  customs: CustomsAccountSettings
  send: SendSettings
  automation: { tier: AutomationTier }
  inbox: InboxSettings
  ui: { theme: 'light' | 'dark' }
  migration: { done: boolean; lastRun: string; sourceDir: string }
}

export interface SettingsPatch {
  sender?: Partial<SenderSettings>
  smtp?: Partial<MailAccountSettings> & { password?: string; clearPassword?: boolean }
  imap?: Partial<ImapAccountSettings> & { password?: string; clearPassword?: boolean }
  customs?: { user?: string; password?: string; clearPassword?: boolean; autoLogin?: boolean }
  send?: Partial<SendSettings>
  automation?: { tier?: AutomationTier }
  inbox?: Partial<InboxSettings>
  ui?: { theme?: 'light' | 'dark' }
  migration?: { sourceDir?: string }
}

export interface ConnectionTestResult {
  ok: boolean
  detail: string
  latencyMs: number
  hint?: string
}

export interface SmtpTestInput {
  host: string
  port: number
  security: 'ssl' | 'starttls'
  user: string
  password?: string
  from: string
  to?: string
}

export interface ImapTestInput {
  host: string
  port: number
  security: 'ssl' | 'starttls'
  user: string
  password?: string
}

export interface MigrationReport {
  ok: boolean
  sourceDir: string
  alreadyDone: boolean
  companies: { inserted: number; updated: number; skipped: number }
  contacts: { inserted: number; skipped: number; existing?: number }
  messages: { inserted: number; skipped: number; existing?: number }
  sends: { imported: number }
  optouts: { imported: number }
  warnings: string[]
  finishedAt: string
  policy?: ImportPolicy
  mode?: 'initial' | 'incremental' | 'force'
}

export type ImportPolicy = 'keep' | 'overwrite'

export interface ImportFileStat {
  key: 'buyers' | 'contacts' | 'drafts' | 'optout' | 'sends'
  label: string
  path: string
  exists: boolean
  rows: number
  size: number
  mtime: string | null
  changed: boolean
}

export interface ImportCompanySample {
  code: string
  name: string
  changedFields: string[]
  isNew: boolean
}

export interface ImportPreview {
  sourceDir: string
  files: ImportFileStat[]
  companies: {
    newCount: number
    changedCount: number
    unchangedCount: number
    total: number
    samples: ImportCompanySample[]
  }
  contacts: {
    newCount: number
    existingCount: number
    skipped: number
    total: number
    samples: { email: string; company: string; priority: number }[]
  }
  drafts: {
    newCount: number
    existingCount: number
    skipped: number
    total: number
    samples: { draftCode: string; toEmail: string; company: string }[]
  }
  optouts: { newCount: number; existingCount: number; total: number; samples: string[] }
  sends: { newCount: number; total: number }
  warnings: string[]
  needsImport: boolean
  lastImport: {
    at: string
    policy: ImportPolicy
    sourceDir: string
    companies: number
    contacts: number
    messages: number
    optouts: number
  } | null
}

export interface LeadCheck {
  id: string
  label: string
  status: 'ok' | 'warn' | 'fail'
  detail: string
  hint?: string
}

export interface LeadsDoctor {
  checkedAt: string
  sourceDir: string
  checks: LeadCheck[]
  counts: {
    readyWithDomain: number
    needsDomain: number
    contacts: number
    pendingDrafts: number
    optouts: number
  }
}

export interface MigrationStatus {
  done: boolean
  lastRun: string
  sourceDir: string
  counts: { companies: number; contacts: number; messages: number; inbound: number; optouts: number }
}

export interface SystemInfo {
  appVersion: string
  electron: string
  chrome: string
  node: string
  dataDir: string
  dbPath: string
  logsDir: string
}
