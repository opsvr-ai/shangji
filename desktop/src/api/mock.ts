import type {
  ApiResult,
  AppInfo,
  CompanyFacets,
  CompanyFilters,
  CompanyListRow,
  ContactAddResult,
  CustomsAuthStatus,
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
  DashboardBreakdownRow,
  DashboardDrill,
  DashboardStats,
  DashboardTrendPoint,
  GenerateResult,
  JobRunRow,
  ImportPreview,
  InboundRow,
  LeadsDoctor,
  MessageRow,
  MigrationReport,
  ScheduleOverview,
  ScheduleRow,
  ScheduleSpec,
  PrecheckResult,
  SendProgressItem,
  SendSummary,
  SettingsPayload,
  SyncResult,
  TemplateRow,
  TemplateValidation,
} from '@shared/types'
import { DEFAULT_TEMPLATES } from '@shared/defaultTemplates'
import { TEMPLATE_VARS } from '@shared/constants'
import type { WindowApi } from './index'

/**
 * 浏览器预览用的 mock（只在没有 window.api 时启用，例如 Vite 里打开）。
 * 数据是样例，不是真实商机；真实数据由 Electron 主进程提供。
 */
const iso = (date: Date) => date.toISOString()
const daysAgo = (days: number) => iso(new Date(Date.now() - days * 86400000))

const SENDER = {
  name: 'Li Wei',
  title: 'Export Manager',
  company: 'Tianjin Greentag Technology Co., Ltd.',
  address: 'No. 18 Haitai West Road, Huayuan Industrial Park, Tianjin 300384, China',
  phone: '+86 22 8371 6620',
  email: 'li.wei@greentagchem.com',
}

const companies: CompanyListRow[] = [
  {
    id: 1,
    code: 'B006',
    name: 'Ecuacorriente S.A.',
    country: '厄瓜多尔',
    nature: '矿山',
    tier: 'A',
    tickets: 45,
    amountUsd: 10242422,
    lastDate: '2026-09-15',
    productDesc: 'SIBX 90% PELLET',
    domain: 'corriente.com.ec',
    domainConfidence: 'verified',
    status: 'done',
    notes: 'Mirador 铜矿，采购部有明确职位信息',
    contactCount: 3,
    priority1: 2,
    lastSentAt: null,
  },
  {
    id: 2,
    code: 'B020',
    name: 'AngloGold Ashanti Ltd',
    country: '南非',
    nature: '矿山',
    tier: 'A',
    tickets: 210,
    amountUsd: 18420000,
    lastDate: '2026-10-28',
    productDesc: 'PAX 90% PELLET',
    domain: 'anglogoldashanti.com',
    domainConfidence: 'verified',
    status: 'done',
    notes: '',
    contactCount: 4,
    priority1: 2,
    lastSentAt: null,
  },
  {
    id: 3,
    code: 'B024',
    name: 'Barrick Gold Corporation',
    country: '加拿大',
    nature: '矿山',
    tier: 'A',
    tickets: 120,
    amountUsd: 9210000,
    lastDate: '2026-10-02',
    productDesc: 'SIBX 90% PELLET / SIPX',
    domain: 'barrick.com',
    domainConfidence: 'high',
    status: 'done',
    notes: '',
    contactCount: 2,
    priority1: 1,
    lastSentAt: null,
  },
  {
    id: 4,
    code: 'B028',
    name: 'Chinalco Mining Peru S.A.',
    country: '秘鲁',
    nature: '矿山·中资',
    tier: 'A',
    tickets: 88,
    amountUsd: 6710000,
    lastDate: '2026-08-21',
    productDesc: 'PAX / SIBX',
    domain: 'chinalco.com.pe',
    domainConfidence: 'verified',
    status: 'done',
    notes: 'Toromocho 项目',
    contactCount: 2,
    priority1: 1,
    lastSentAt: daysAgo(3),
  },
  {
    id: 5,
    code: 'B031',
    name: 'Quimicos Goicochea S.A.C.',
    country: '秘鲁',
    nature: '经销商',
    tier: 'B',
    tickets: 34,
    amountUsd: 780000,
    lastDate: '2026-07-19',
    productDesc: 'SIBX 90% PELLET',
    domain: 'quimicosgoicochea.com',
    domainConfidence: 'medium',
    status: 'done',
    notes: '利马矿业化学品分销商',
    contactCount: 2,
    priority1: 0,
    lastSentAt: null,
  },
  {
    id: 6,
    code: 'B048',
    name: 'Quadra Chemicals Ltd',
    country: '加拿大',
    nature: '经销商',
    tier: 'B',
    tickets: 52,
    amountUsd: 1350000,
    lastDate: '2026-09-08',
    productDesc: 'SIPX / SBX',
    domain: 'quadrachemicals.com',
    domainConfidence: 'verified',
    status: 'ready',
    notes: 'CASL 辖区，需要更明确的退订说明',
    contactCount: 2,
    priority1: 0,
    lastSentAt: null,
  },
  {
    id: 7,
    code: 'B040',
    name: 'Amman Mineral Nusa Tenggara',
    country: '印尼',
    nature: '矿山',
    tier: 'B',
    tickets: 76,
    amountUsd: 3900000,
    lastDate: '2026-10-11',
    productDesc: 'PAX 90% PELLET',
    domain: 'amman.co.id',
    domainConfidence: 'verified',
    status: 'done',
    notes: '',
    contactCount: 3,
    priority1: 1,
    lastSentAt: daysAgo(5),
  },
  {
    id: 8,
    code: 'B015',
    name: 'Norin Mining (Congo) SARL',
    country: '刚果（金）',
    nature: '矿山·中资',
    tier: 'A',
    tickets: 66,
    amountUsd: 4400000,
    lastDate: '2026-06-30',
    productDesc: 'SIBX / PAX',
    domain: 'norinmining.com',
    domainConfidence: 'verified',
    status: 'done',
    notes: '中资集团总部，走中文模板',
    contactCount: 2,
    priority1: 1,
    lastSentAt: null,
  },
  {
    id: 9,
    code: 'B002',
    name: 'Richchem Sarl',
    country: '坦桑尼亚',
    nature: '经销商',
    tier: 'B',
    tickets: 30,
    amountUsd: 10242422,
    lastDate: '2026-09-15',
    productDesc: '',
    domain: '',
    domainConfidence: '',
    status: 'no_domain',
    notes: '查不到官网；其中国供应商为北京瑞诚，可反向引荐',
    contactCount: 0,
    priority1: 0,
    lastSentAt: null,
  },
]

let contactSeq = 1
function contact(
  companyId: number,
  name: string,
  title: string,
  email: string,
  priority: number,
  extra: Partial<ContactRow> = {},
): ContactRow {
  return {
    id: contactSeq++,
    companyId,
    name,
    title,
    email,
    emailDomain: email.split('@')[1] || '',
    matchType: 'exact',
    priority,
    hasProcTitle: priority === 1,
    mxOk: true,
    mxHost: 'mx.' + (email.split('@')[1] || 'example.com'),
    kind: 'person',
    linkedin: '',
    valid: true,
    lastContactedAt: null,
    ...extra,
  }
}

const contacts: ContactRow[] = [
  contact(1, 'Dennis Alejandro Llangari', 'Procurement and Logistics Coordinator', 'dennis.llangari@corriente.com.ec', 1),
  contact(1, 'Jaime Salazar Cajamarca', 'Coordinator of Procurement & Logistics', 'salazarj@corriente.com.ec', 1),
  contact(1, 'Andrea Paredes', 'Supply Chain Analyst', 'aparede@corriente.com.ec', 2),
  contact(2, 'Thabo Mokoena', 'Procurement Manager', 'thabo.mokoena@anglogoldashanti.com', 1),
  contact(2, 'Esther Nyathi', 'Category Buyer – Reagents', 'esther.nyathi@anglogoldashanti.com', 1),
  contact(2, 'Sipho Dlamini', 'Supply Chain Lead', 'sipho.dlamini@anglogoldashanti.com', 2),
  contact(3, 'Michael Tremblay', 'Global Category Manager', 'michael.tremblay@barrick.com', 1),
  contact(3, 'Renee Cote', 'Procurement Specialist', 'renee.cote@barrick.com', 2),
  contact(4, 'Carlos Mendoza', 'Gerente de Compras', 'c.mendoza@chinalco.com.pe', 1),
  contact(4, 'Rosa Huaman', 'Analista de Suministros', 'r.huaman@chinalco.com.pe', 2),
  contact(5, 'Patricia Ramirez', 'Gerente Comercial', 'p.ramirez@quimicosgoicochea.com', 2),
  contact(5, 'Luis Alvarez', 'Compras', 'l.alvarez@quimicosgoicochea.com', 2),
  contact(6, 'David Chen', 'Purchasing Manager', 'david.chen@quadrachemicals.com', 2),
  contact(6, 'Marie Lafleur', 'Category Buyer', 'marie.lafleur@quadrachemicals.com', 2),
  contact(7, 'Budi Santoso', 'Procurement Superintendent', 'budi.santoso@amman.co.id', 1),
  contact(7, 'Rina Wijaya', 'Buyer', 'rina.wijaya@amman.co.id', 2),
  contact(7, 'Agus Pratama', 'Logistics', 'agus.pratama@amman.co.id', 2),
  contact(8, '张伟', '采购部经理', 'zhang.wei@norinmining.com', 1),
  contact(8, '李娜', '供应链主管', 'li.na@norinmining.com', 2),
]

function mockContact(companyId: number, input: ContactCreateInput): ContactRow {
  const company = companies.find((item) => item.id === companyId)
  const email = String(input.email || '').trim().toLowerCase()
  const domain = email.split('@')[1] || ''
  const title = String(input.title || '').trim()
  return {
    id: contactSeq++,
    companyId,
    name: String(input.name || '').trim(),
    title,
    email,
    emailDomain: domain,
    matchType: company?.domain === domain ? 'exact' : 'other',
    priority: Number(input.priority || 2),
    hasProcTitle: /procurement|purchas|buyer|sourcing|supply|采购|买手|供应链/i.test(title),
    mxOk: input.mxOk ?? null,
    mxHost: String(input.mxHost || ''),
    kind: String(input.kind || 'person'),
    linkedin: String(input.linkedin || ''),
    valid: true,
    lastContactedAt: null,
  }
}

const makeBody = (segment: string, company: string, first: string): string => {
  const source = DEFAULT_TEMPLATES.find((t) => t.segment === segment)?.body || ''
  return source
    .replace(/\{first\}/g, first)
    .replace(/\{company\}/g, company)
    .replace(/\{country\}/g, '')
    .replace(
      /\{spec_line\}/g,
      segment === 'cn'
        ? ''
        : 'We understand SIBX collectors are typically used in flotation circuits like yours; these are the grades we produce in volume.\n',
    )
    .replace(/\{sender_name\}/g, SENDER.name)
    .replace(/\{sender_title\}/g, SENDER.title)
    .replace(/\{sender_company\}/g, SENDER.company)
    .replace(/\{sender_address\}/g, SENDER.address)
    .replace(/\{sender_phone\}/g, SENDER.phone)
    .replace(/\{sender_email\}/g, SENDER.email)
    .replace(/^$/gm, '')
}

let messageSeq = 1
function message(
  companyId: number,
  contactId: number,
  segment: 'mining' | 'dealer' | 'cn',
  status: MessageRow['status'],
  extra: Partial<MessageRow> = {},
): MessageRow {
  const company = companies.find((c) => c.id === companyId)!
  const person = contacts.find((c) => c.id === contactId)!
  const subjectTemplate = DEFAULT_TEMPLATES.find((t) => t.segment === segment)!.subject
  const first = segment === 'cn' ? person.name : person.name.split(' ')[0] || 'Purchasing Team'
  const subject = subjectTemplate.replace(/\{company\}/g, company.name)
  return {
    id: messageSeq++,
    draftCode: `D${String(messageSeq).padStart(4, '0')}`,
    companyId,
    contactId,
    segment,
    toEmail: person.email,
    toName: person.name,
    toTitle: person.title,
    companyName: company.name,
    country: company.country,
    subject,
    body: makeBody(segment, company.name, first),
    status,
    error: '',
    errorCode: '',
    approvedAt: status === 'approved' ? daysAgo(1) : null,
    sentAt: status === 'sent' ? daysAgo(3) : null,
    createdAt: daysAgo(2),
    ...extra,
  }
}

const messages: MessageRow[] = [
  message(1, 1, 'mining', 'approved'),
  message(2, 4, 'mining', 'approved'),
  message(3, 7, 'mining', 'pending', {
    body: 'Dear Michael,\n\nTODO_+86 phone placeholder\n\nBest regards,\nTODO_你的英文名',
  }),
  message(4, 10, 'mining', 'pending'),
  message(6, 13, 'dealer', 'pending', {
    toEmail: 'purchase.quadra@gmail.com',
    toName: 'Purchase Dept',
    toTitle: '',
  }),
  message(8, 18, 'cn', 'sent'),
  message(7, 15, 'mining', 'sent'),
]

const inbound: InboundRow[] = [
  {
    id: 1,
    messageId: '<reply-001@corriente.com.ec>',
    fromEmail: 'dennis.llangari@corriente.com.ec',
    fromName: 'Dennis Llangari',
    subject: 'Re: Xanthate supply — PAX / SIBX 90% pellet for Ecuacorriente S.A.',
    snippet:
      'Dear Li Wei, thanks for the data sheet. Please send your quotation for 20 MT SIBX 90% pellet, CIF Guayaquil, with COA and lead time.',
    body: 'Dear Li Wei,\n\nThanks for the data sheet. Please send your quotation for 20 MT SIBX 90% pellet, CIF Guayaquil, with COA and lead time.\n\nBest regards,\nDennis Llangari\nProcurement and Logistics Coordinator',
    category: 'reply',
    receivedAt: daysAgo(0.2),
    isRead: false,
    contactId: 1,
    companyId: 1,
    companyName: 'Ecuacorriente S.A.',
    contactName: 'Dennis Alejandro Llangari',
  },
  {
    id: 2,
    messageId: '<bounce-002@mailer-daemon>',
    fromEmail: 'mailer-daemon@exmail.qq.com',
    fromName: 'Mail Delivery System',
    subject: 'Undelivered Mail Returned to Sender',
    snippet: 'renee.cote@barrick.com: host mx.barrick.com said 550 5.1.1 user unknown',
    body: 'This is the mail system at host smtp.exmail.qq.com.\n\n<renee.cote@barrick.com>: host mx.barrick.com said: 550 5.1.1 user unknown',
    category: 'bounce',
    receivedAt: daysAgo(0.6),
    isRead: false,
    contactId: 8,
    companyId: 3,
    companyName: 'Barrick Gold Corporation',
    contactName: 'Renee Cote',
  },
  {
    id: 3,
    messageId: '<unsub-003@quadrachemicals.com>',
    fromEmail: 'david.chen@quadrachemicals.com',
    fromName: 'David Chen',
    subject: 'Re: Xanthate (PAX / SIBX / SIPX) — bulk supply for Quadra Chemicals Ltd',
    snippet: 'Please remove our address from your list. We are not interested at this time.',
    body: 'Please remove our address from your list. We are not interested at this time.',
    category: 'unsubscribe',
    receivedAt: daysAgo(1),
    isRead: false,
    contactId: 13,
    companyId: 6,
    companyName: 'Quadra Chemicals Ltd',
    contactName: 'David Chen',
  },
  {
    id: 4,
    messageId: '<auto-004@anglogoldashanti.com>',
    fromEmail: 'thabo.mokoena@anglogoldashanti.com',
    fromName: 'Thabo Mokoena',
    subject: 'Automatic reply: Xanthate supply — PAX / SIBX 90% pellet',
    snippet:
      'I am currently on annual leave and will be back on 15 December. For urgent procurement matters please contact Esther Nyathi.',
    body: 'I am currently on annual leave and will be back on 15 December.\n\nFor urgent procurement matters please contact Esther Nyathi.',
    category: 'auto',
    receivedAt: daysAgo(1.4),
    isRead: true,
    contactId: 4,
    companyId: 2,
    companyName: 'AngloGold Ashanti Ltd',
    contactName: 'Thabo Mokoena',
  },
  {
    id: 5,
    messageId: '<reply-005@amman.co.id>',
    fromEmail: 'budi.santoso@amman.co.id',
    fromName: 'Budi Santoso',
    subject: 'Re: Xanthate supply — PAX / SIBX 90% pellet for Amman Mineral',
    snippet: 'Can you share the MSDS and your typical container load for PAX? We are reviewing suppliers for Q1.',
    body: 'Can you share the MSDS and your typical container load for PAX? We are reviewing suppliers for Q1.\n\nBudi Santoso',
    category: 'reply',
    receivedAt: daysAgo(2.2),
    isRead: true,
    contactId: 15,
    companyId: 7,
    companyName: 'Amman Mineral Nusa Tenggara',
    contactName: 'Budi Santoso',
  },
  {
    id: 6,
    messageId: '<reply-006@corriente.com.ec>',
    fromEmail: 'salazarj@corriente.com.ec',
    fromName: 'Jaime Salazar',
    subject: 'Re: Xanthate supply — PAX / SIBX 90% pellet',
    snippet: 'We already have a local supplier. Please keep us on file for future tenders.',
    body: 'We already have a local supplier. Please keep us on file for future tenders.\n\nJaime Salazar',
    category: 'reply',
    receivedAt: daysAgo(3.5),
    isRead: true,
    contactId: 2,
    companyId: 1,
    companyName: 'Ecuacorriente S.A.',
    contactName: 'Jaime Salazar Cajamarca',
  },
  {
    id: 7,
    messageId: '<reply-007@quimicosgoicochea.com>',
    fromEmail: 'p.ramirez@quimicosgoicochea.com',
    fromName: 'Patricia Ramirez',
    subject: 'Re: Xanthate (PAX / SIBX / SIPX) — bulk supply',
    snippet: 'Please send price list for SIPX and SBX, 1 x 20ft per month.',
    body: 'Please send price list for SIPX and SBX, 1 x 20ft per month.\n\nPatricia',
    category: 'reply',
    receivedAt: daysAgo(4.1),
    isRead: true,
    contactId: 11,
    companyId: 5,
    companyName: 'Quimicos Goicochea S.A.C.',
    contactName: 'Patricia Ramirez',
  },
]

const templates: TemplateRow[] = DEFAULT_TEMPLATES.map((tpl, index) => ({
  id: index + 1,
  name: tpl.name,
  segment: tpl.segment as TemplateRow['segment'],
  subject: tpl.subject,
  body: tpl.body,
  enabled: true,
  isActive: true,
  version: 3,
  updatedAt: daysAgo(6),
}))

let settings: SettingsPayload = {
  sender: { ...SENDER },
  smtp: {
    host: 'smtp.exmail.qq.com',
    port: 465,
    security: 'ssl',
    user: 'li.wei@greentagchem.com',
    from: 'li.wei@greentagchem.com',
    fromName: 'Li Wei',
    passwordConfigured: true,
  },
  imap: {
    host: 'imap.exmail.qq.com',
    port: 993,
    security: 'ssl',
    user: 'li.wei@greentagchem.com',
    passwordConfigured: true,
  },
  customs: { user: 'gltg001', passwordConfigured: true, autoLogin: true },
  send: {
    dailyLimit: 30,
    domainLimit: 30,
    intervalSeconds: 120,
    windowStart: '09:00',
    windowEnd: '17:30',
    weekdaysOnly: true,
  },
  automation: { tier: 'balanced' },
  inbox: { autoSync: true, syncIntervalMinutes: 5, notify: true },
  ui: { theme: 'light' },
  migration: { done: true, lastRun: daysAgo(1), sourceDir: 'E:\\日常办公\\商机探索\\leads' },
}

const nextAt = (time: string): string => {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  const [hour, minute] = time.split(':').map(Number)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

let mockAutoStart = false
let mockRunSeq = 3
let mockSchedules: ScheduleRow[] = [
  {
    id: 1,
    kind: 'send',
    name: '工作日自动发信',
    spec: { freq: 'weekdays', times: ['10:00', '14:00'], weekday: 1, intervalMinutes: 120 },
    enabled: false,
    misfireGraceSeconds: 60,
    lastRun: daysAgo(1),
    nextRun: nextAt('10:00'),
    lastStatus: 'success',
    lastDetail: '成功 3 · 失败 0 · 拦截 0（今日 12/30）',
    failCount: 0,
    updatedAt: daysAgo(2),
  },
  {
    id: 2,
    kind: 'report',
    name: '每日日报',
    spec: { freq: 'daily', times: ['18:30'], weekday: 1, intervalMinutes: 60 },
    enabled: true,
    misfireGraceSeconds: 600,
    lastRun: daysAgo(0.1),
    nextRun: nextAt('18:30'),
    lastStatus: 'success',
    lastDetail: '已写入 report-2026-12-07.md',
    failCount: 0,
    updatedAt: daysAgo(3),
  },
]
let mockRuns: JobRunRow[] = [
  {
    id: 2,
    scheduleId: 2,
    kind: 'report',
    trigger: 'schedule',
    startedAt: daysAgo(0.1),
    finishedAt: daysAgo(0.1),
    status: 'success',
    detail: '已写入 report-2026-12-07.md',
    durationMs: 180,
  },
  {
    id: 1,
    scheduleId: 1,
    kind: 'send',
    trigger: 'schedule',
    startedAt: daysAgo(1),
    finishedAt: daysAgo(0.99),
    status: 'success',
    detail: '成功 3 · 失败 0 · 拦截 0（今日 12/30）',
    durationMs: 382000,
  },
]

const listeners = new Map<string, Set<(payload: unknown) => void>>()
function emit(channel: string, payload: unknown): void {
  for (const handler of listeners.get(channel) ?? []) handler(payload)
}
function subscribe(channel: string) {
  return (callback: (payload: never) => void): (() => void) => {
    const set = listeners.get(channel) ?? new Set()
    listeners.set(channel, set)
    set.add(callback as unknown as (payload: unknown) => void)
    return () => set.delete(callback as unknown as (payload: unknown) => void)
  }
}

const ok = <T>(data: T): Promise<ApiResult<T>> => Promise.resolve({ ok: true, data })
const fail = (error: string): Promise<ApiResult<never>> => Promise.resolve({ ok: false, error })

function renderVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{([a-z_]+)\}/g, (match, key: string) => (key in vars ? vars[key] : match))
}

function previewOf(segment: 'mining' | 'dealer' | 'cn', subject: string, body: string): TemplateValidation {
  const sampleVars: Record<string, string> = {
    first: segment === 'cn' ? '张伟' : 'Dennis',
    company: 'Ecuacorriente S.A.',
    country: '厄瓜多尔',
    spec_line:
      segment === 'cn'
        ? ''
        : 'We understand SIBX collectors are typically used in flotation circuits like yours; these are the grades we produce in volume.\n',
    sender_name: SENDER.name,
    sender_title: SENDER.title,
    sender_company: SENDER.company,
    sender_address: SENDER.address,
    sender_phone: SENDER.phone,
    sender_email: SENDER.email,
  }
  const previewSubject = renderVars(subject, sampleVars)
  const previewBody = renderVars(body, sampleVars)
  const known = new Set<string>(TEMPLATE_VARS)
  const found = new Set<string>()
  for (const text of [subject, body]) {
    for (const match of text.matchAll(/\{([a-z][a-z0-9_]*)\}/g)) found.add(match[1])
  }
  const unknown = [...found].filter((v) => !known.has(v))
  const left = new Set<string>()
  for (const text of [previewSubject, previewBody]) {
    for (const match of text.matchAll(/\{([a-z][a-z0-9_]*)\}/g)) left.add(match[1])
  }
  const errors: string[] = []
  if (unknown.length) errors.push(`未知变量：${unknown.map((v) => `{${v}}`).join('、')}`)
  if (left.size) errors.push(`变量未被替换：${[...left].map((v) => `{${v}}`).join('、')}`)
  if (!subject.trim()) errors.push('主题不能为空')
  if (!body.trim()) errors.push('正文不能为空')
  if (/TODO_/.test(subject + body)) errors.push('模板里还有 TODO_ 占位符')
  return {
    ok: errors.length === 0,
    errors,
    warnings: [],
    unresolved: [...left],
    previewSubject,
    previewBody,
  }
}

const todaySent = 12

function policyFor(row: MessageRow) {
  const blockers: { code: string; message: string }[] = []
  const warnings: { code: string; message: string }[] = []
  if (/TODO_/.test(row.subject + row.body)) {
    blockers.push({ code: 'TODO_PLACEHOLDER', message: '主题或正文仍含 TODO_ 占位符，先补全发件人/联系人信息' })
  }
  const domain = row.toEmail.split('@')[1] || ''
  const company = companies.find((c) => c.id === row.companyId)
  if (company && domain !== company.domain) {
    blockers.push({ code: 'CROSS_DOMAIN', message: `收件域名 ${domain} 与公司域名 ${company.domain} 不一致` })
  }
  if (todaySent >= settings.send.dailyLimit) {
    blockers.push({ code: 'DAILY_LIMIT', message: `今日已发 ${todaySent} 封，达到单日上限` })
  }
  if (row.status === 'sent') blockers.push({ code: 'DUPLICATE_SEND', message: '该邮箱已有成功发送记录' })
  if (todaySent >= settings.send.dailyLimit - 3) {
    warnings.push({ code: 'QUOTA_LOW', message: '今日额度不足 3 封' })
  }
  return { blockers, warnings }
}

function scheduleOverview(): ScheduleOverview {
  return {
    schedules: mockSchedules,
    sync: {
      enabled: settings.inbox.autoSync,
      intervalMinutes: settings.inbox.syncIntervalMinutes,
      lastRun: daysAgo(0.05),
      detail: '演示数据：最近一次拉取 8 封，新增 0',
      ok: true,
    },
    autoStart: mockAutoStart,
    autoStartEffective: false,
  }
}

export const mockApi: WindowApi = {
  app: {
    info: () =>
      ok<AppInfo>({
        version: '0.2.0',
        dataDir: 'C:\\Users\\11490\\AppData\\Roaming\\leadops\\data',
        dbPath: 'C:\\Users\\11490\\AppData\\Roaming\\leadops\\data\\leads.db',
        tier: 'balanced',
        unread: inbound.filter((item) => !item.isRead).length,
        todaySent,
        dailyLimit: settings.send.dailyLimit,
        migrationDone: true,
        senderConfigured: true,
        smtpConfigured: true,
        imapConfigured: true,
      }),
    systemInfo: () =>
      ok({
        appVersion: '0.2.0',
        electron: '45.6.1',
        chrome: '156.0.8078.129',
        node: '24.23.0',
        dataDir: 'C:\\Users\\11490\\AppData\\Roaming\\leadops\\data',
        dbPath: 'C:\\Users\\11490\\AppData\\Roaming\\leadops\\data\\leads.db',
        logsDir: 'C:\\Users\\11490\\AppData\\Roaming\\leadops\\data\\logs',
      }),
    openDataDir: () => ok(true),
    setTheme: (theme) => {
      settings.ui.theme = theme
      return ok(theme)
    },
    setAutoStart: (enabled) => {
      mockAutoStart = enabled
      return ok({ enabled, effective: false })
    },
  },
  settings: {
    get: () => ok(settings),
    save: (patch) => {
      const input = patch as Record<string, Partial<SettingsPayload> & Record<string, unknown>>
      settings = {
        ...settings,
        ...(input.sender ? { sender: { ...settings.sender, ...input.sender } } : {}),
        ...(input.smtp ? { smtp: { ...settings.smtp, ...input.smtp } } : {}),
        ...(input.imap ? { imap: { ...settings.imap, ...input.imap } } : {}),
        ...(input.send ? { send: { ...settings.send, ...input.send } } : {}),
        ...(input.inbox ? { inbox: { ...settings.inbox, ...input.inbox } } : {}),
        ...(input.automation ? { automation: { ...settings.automation, ...input.automation } } : {}),
        ...(input.ui ? { ui: { ...settings.ui, ...input.ui } } : {}),
        ...(input.migration ? { migration: { ...settings.migration, ...input.migration } } : {}),
      }
      settings.smtp.passwordConfigured = true
      settings.imap.passwordConfigured = true
      return ok(settings)
    },
    testSmtp: () =>
      Promise.resolve({
        ok: true,
        data: { ok: true, detail: '已连接 smtp.exmail.qq.com:465，登录成功（演示数据）', latencyMs: 412 },
      }),
    testImap: () =>
      Promise.resolve({
        ok: true,
        data: { ok: true, detail: '已连接 imap.exmail.qq.com:993，14 个邮箱目录（INBOX 可用）', latencyMs: 688 },
      }),
    testSend: () => ok({ ok: true, detail: '已发送到测试邮箱（演示数据，不会真的发出）' }),
  },
  customs: {
    status: () =>
      ok<CustomsAuthStatus>({
        loggedIn: true,
        checkedAt: new Date().toISOString(),
        mode: 'account',
        user: settings.customs.user,
        accountConfigured: settings.customs.passwordConfigured,
        autoLogin: settings.customs.autoLogin,
      }),
    login: () => ok(true),
    saveAccount: ({ user }: { user: string }) => {
      settings.customs = { user, passwordConfigured: true, autoLogin: true }
      return ok<CustomsAuthStatus>({
        loggedIn: true,
        checkedAt: new Date().toISOString(),
        mode: 'account',
        user,
        accountConfigured: true,
        autoLogin: true,
      })
    },
    autoLogin: () =>
      ok<CustomsAuthStatus>({
        loggedIn: true,
        checkedAt: new Date().toISOString(),
        mode: 'account',
        user: settings.customs.user,
        accountConfigured: settings.customs.passwordConfigured,
        autoLogin: true,
      }),
    forgetAccount: () => {
      settings.customs = { user: '', passwordConfigured: false, autoLogin: false }
      return ok<CustomsAuthStatus>({
        loggedIn: false,
        checkedAt: new Date().toISOString(),
        mode: 'none',
        user: '',
        accountConfigured: false,
        autoLogin: false,
      })
    },
    logout: () => {
      settings.customs.autoLogin = false
      return ok<CustomsAuthStatus>({
        loggedIn: false,
        checkedAt: new Date().toISOString(),
        mode: 'none',
        user: settings.customs.user,
        accountConfigured: settings.customs.passwordConfigured,
        autoLogin: false,
      })
    },
    query: (input: CustomsQueryInput) =>
      ok<CustomsQueryResult>({
        total: 6,
        rows: [
          { merchantId: 'M1', name: 'Minera Shouxin Peru S.A.', country: '秘鲁', count: 12, amountUsd: 980000, lastDate: '2026-10-18' },
          { merchantId: 'M2', name: 'Ecuacorriente S.A.', country: '厄瓜多尔', count: 8, amountUsd: 620000, lastDate: '2026-09-30' },
          { merchantId: 'M3', name: 'AngloGold Ashanti Ltd', country: '加纳', count: 6, amountUsd: 510000, lastDate: '2026-10-02' },
          { merchantId: 'M4', name: 'PT Amman Mineral Nusa Tenggara', country: '印度尼西亚', count: 5, amountUsd: 430000, lastDate: '2026-08-21' },
          { merchantId: 'M5', name: 'Kibali Goldmines S.A.', country: '刚果金', count: 4, amountUsd: 350000, lastDate: '2026-07-15' },
          { merchantId: 'M6', name: 'Barrick Gold Corporation', country: '加拿大', count: 3, amountUsd: 280000, lastDate: '2026-06-28' },
        ],
        warnings: [],
        query: input,
        source: 'merchant',
      }),
    import: ({ rows }: { rows: CustomsBuyerRow[] }) =>
      ok<CustomsImportResult>({ runId: 1, inserted: rows.length, updated: 0, skipped: 0, errors: [] }),
    history: () =>
      ok<CustomsRunRow[]>([
        {
          id: 1,
          hsCode: '29309020',
          countryCode: 'PE',
          dateFrom: '2025-11-01',
          dateTo: '2026-10-31',
          dataType: '02',
          total: 6,
          fetched: 6,
          inserted: 6,
          updated: 0,
          skipped: 0,
          status: 'ok',
          error: '',
          createdAt: new Date().toISOString(),
        },
      ]),
  },
  leads: {
    findEmails: ({ companyId, useSearch }) => {
      const company = companies.find((item) => item.id === companyId)
      if (!company) return fail('商机不存在')
      const domain = company.domain
      if (!domain) {
        return ok<FindEmailsResult>({
          companyId,
          domain: '',
          pagesScanned: 0,
          candidates: [],
          warnings: ['这家公司还没有域名，先补域名再找邮箱。'],
        })
      }
      const base: EmailCandidate[] = [
        {
          email: `procurement@${domain}`,
          domain,
          mxOk: true,
          mxHost: `mx.${domain}`,
          score: 90,
          reasons: ['公司域名', '联系页', 'MX 正常'],
          sourceUrl: `https://${domain}/contact`,
          snippet: 'For procurement and supply chain enquiries, please contact our purchasing team.',
          alreadyExists: contacts.some((item) => item.email === `procurement@${domain}`),
          suggestedPriority: 2,
        },
        {
          email: `sales@${domain}`,
          domain,
          mxOk: true,
          mxHost: `mx.${domain}`,
          score: 75,
          reasons: ['公司域名', '角色邮箱', 'MX 正常'],
          sourceUrl: `https://${domain}/`,
          snippet: 'Sales office — email us for product data sheets and quotations.',
          alreadyExists: contacts.some((item) => item.email === `sales@${domain}`),
          suggestedPriority: 2,
        },
        {
          email: `info@${domain}`,
          domain,
          mxOk: true,
          mxHost: `mx.${domain}`,
          score: 70,
          reasons: ['公司域名', '角色邮箱', 'MX 正常'],
          sourceUrl: `https://${domain}/contact-us`,
          snippet: 'General enquiries: info@' + domain,
          alreadyExists: contacts.some((item) => item.email === `info@${domain}`),
          suggestedPriority: 2,
        },
      ]
      if (useSearch) {
        base.push({
          email: `purchasing.team@${domain}`,
          domain,
          mxOk: true,
          mxHost: `mx.${domain}`,
          score: 80,
          reasons: ['公司域名', '公开搜索', 'MX 正常'],
          sourceUrl: 'DuckDuckGo',
          snippet: 'Purchasing team contact found on a public trade directory.',
          alreadyExists: false,
          suggestedPriority: 2,
        })
      }
      return ok<FindEmailsResult>({
        companyId,
        domain,
        pagesScanned: useSearch ? 6 : 3,
        candidates: base,
        warnings: [],
      })
    },
    scan: () =>
      ok<ImportPreview>({
        sourceDir: settings.migration.sourceDir,
        files: [
          { key: 'buyers', label: 'buyers.csv', path: settings.migration.sourceDir + '\\buyers.csv', exists: true, rows: 55, size: 10363, mtime: daysAgo(0.2), changed: true },
          { key: 'contacts', label: '联系人', path: settings.migration.sourceDir + '\\emails_validated.csv', exists: true, rows: 17011, size: 3512892, mtime: daysAgo(0.2), changed: true },
          { key: 'drafts', label: 'drafts.csv', path: settings.migration.sourceDir + '\\drafts.csv', exists: true, rows: 24, size: 28036, mtime: daysAgo(0.3), changed: false },
          { key: 'optout', label: 'optout.csv', path: settings.migration.sourceDir + '\\optout.csv', exists: false, rows: 0, size: 0, mtime: null, changed: false },
          { key: 'sends', label: 'sends.csv', path: settings.migration.sourceDir + '\\sends.csv', exists: false, rows: 0, size: 0, mtime: null, changed: false },
        ],
        companies: {
          newCount: 2,
          changedCount: 3,
          unchangedCount: companies.length - 5,
          total: companies.length,
          samples: [
            { code: 'B060', name: 'New Copper Buyer S.A.', changedFields: ['新增'], isNew: true },
            { code: 'B028', name: 'Minera Chinalco Peru S.A.', changedFields: ['采购额', '最近一票'], isNew: false },
          ],
        },
        contacts: {
          newCount: 3,
          existingCount: contacts.length,
          skipped: 3911,
          total: contacts.length + 3914,
          samples: [{ email: 'buyer@newcopper.example', company: 'New Copper Buyer S.A.', priority: 1 }],
        },
        drafts: {
          newCount: 2,
          existingCount: messages.length,
          skipped: 0,
          total: messages.length + 2,
          samples: [{ draftCode: 'D025', toEmail: 'buyer@newcopper.example', company: 'New Copper Buyer S.A.' }],
        },
        optouts: { newCount: 1, existingCount: 2, total: 3, samples: ['old@example.com'] },
        sends: { newCount: 0, total: 0 },
        warnings: ['演示数据：这不是真实扫描结果'],
        needsImport: true,
        lastImport: {
          at: daysAgo(1),
          policy: 'keep',
          sourceDir: settings.migration.sourceDir,
          companies: 55,
          contacts: 13100,
          messages: 24,
          optouts: 0,
        },
      }),
    import: (payload) =>
      ok<MigrationReport>({
        ok: true,
        sourceDir: settings.migration.sourceDir,
        alreadyDone: false,
        companies: { inserted: 2, updated: 0, skipped: 53 },
        contacts: { inserted: 3, skipped: 3911, existing: 13100 },
        messages: { inserted: 2, skipped: 0, existing: 24 },
        sends: { imported: 0 },
        optouts: { imported: 1 },
        warnings: ['演示数据：不会真的写库'],
        finishedAt: iso(new Date()),
        policy: payload?.policy || 'keep',
        mode: 'incremental',
      }),
    doctor: () =>
      ok<LeadsDoctor>({
        checkedAt: iso(new Date()),
        sourceDir: settings.migration.sourceDir,
        checks: [
          { id: 'dir', label: 'leads 目录', status: 'ok', detail: settings.migration.sourceDir },
          { id: 'buyers', label: 'buyers.csv', status: 'ok', detail: '台账文件可读' },
          { id: 'contacts', label: '联系人 CSV', status: 'ok', detail: 'emails_validated.csv' },
          { id: 'raw', label: '挖掘输出目录', status: 'ok', detail: 'raw/ 已存在' },
          { id: 'chrome', label: 'Chrome 进程', status: 'warn', detail: '没有检测到 chrome.exe', hint: '挖掘需要 Chrome 常开且 bsk 扩展连着' },
          { id: 'bsk', label: 'bsk 命令', status: 'ok', detail: 'C:\\Tools\\bsk\\bsk.exe' },
          { id: 'login', label: '易查云登录态', status: 'warn', detail: '无法从外部可靠判断，需人工确认' },
          { id: 'queue', label: '待挖商机', status: 'ok', detail: '6 家有域名待挖' },
          { id: 'fresh', label: '数据新鲜度', status: 'warn', detail: 'buyers.csv 在上次导入后有更新' },
        ],
        counts: { readyWithDomain: 6, needsDomain: 8, contacts: contacts.length, pendingDrafts: 24, optouts: 2 },
      }),
    chooseDir: () => ok(settings.migration.sourceDir),
  },
  migration: {
    status: () =>
      ok({
        done: settings.migration.done,
        lastRun: settings.migration.lastRun,
        sourceDir: settings.migration.sourceDir,
        counts: {
          companies: companies.length,
          contacts: contacts.length,
          messages: messages.length,
          inbound: inbound.length,
          optouts: 2,
        },
      }),
    run: () =>
      ok<MigrationReport>({
        ok: true,
        sourceDir: settings.migration.sourceDir,
        alreadyDone: false,
        companies: { inserted: companies.length, updated: 0, skipped: 1 },
        contacts: { inserted: contacts.length, skipped: 16982 },
        messages: { inserted: messages.length, skipped: 0 },
        sends: { imported: 34 },
        optouts: { imported: 2 },
        warnings: ['演示数据：这不是真实迁移结果'],
        finishedAt: iso(new Date()),
      }),
  },
  dashboard: {
    stats: () => {
      const counts = inbound.reduce<Record<string, number>>((acc, item) => {
        acc[item.category] = (acc[item.category] || 0) + 1
        return acc
      }, {})
      const sentFor = (id: number) => messages.filter((m) => m.companyId === id && m.status === 'sent').length
      const replyFor = (id: number) => inbound.filter((i) => i.companyId === id && i.category === 'reply').length
      const bounceFor = (id: number) => inbound.filter((i) => i.companyId === id && i.category === 'bounce').length

      const group = (field: 'country' | 'nature'): DashboardBreakdownRow[] => {
        const map = new Map<string, { companies: number; contacts: number; sent: number; replies: number; bounces: number }>()
        for (const company of companies) {
          const key = company[field] || '未标注'
          const current = map.get(key) || { companies: 0, contacts: 0, sent: 0, replies: 0, bounces: 0 }
          current.companies += 1
          current.contacts += company.contactCount
          current.sent += sentFor(company.id)
          current.replies += replyFor(company.id)
          current.bounces += bounceFor(company.id)
          map.set(key, current)
        }
        return [...map.entries()]
          .map(([key, value]) => ({
            key,
            ...value,
            replyRate: value.sent ? Math.round((value.replies / value.sent) * 1000) / 10 : 0,
            bounceRate: value.sent ? Math.round((value.bounces / value.sent) * 1000) / 10 : 0,
          }))
          .sort((a, b) => b.companies - a.companies)
      }

      const sentPattern = [0, 2, 4, 3, 6, 5, 7, 0, 1, 3, 8, 6, 4, 2, 5, 7, 3, 0, 6, 9, 4, 5, 2, 7, 6, 3, 8, 4, 12, 6]
      const trend: DashboardTrendPoint[] = sentPattern.map((value, index) => ({
        day: new Date(Date.now() - (29 - index) * 86400000).toISOString().slice(0, 10),
        sent: value,
        replies: index % 5 === 0 ? 1 : 0,
        bounces: index === 24 ? 1 : 0,
        failed: index === 27 ? 1 : 0,
      }))
      const sent30 = trend.reduce((sum, point) => sum + point.sent, 0)
      const replies30 = trend.reduce((sum, point) => sum + point.replies, 0)
      const bounces30 = trend.reduce((sum, point) => sum + point.bounces, 0)
      const failed30 = trend.reduce((sum, point) => sum + point.failed, 0)

      return ok<DashboardStats>({
        companies: companies.length,
        companiesWithDomain: companies.filter((c) => c.domain).length,
        companiesExcluded: 3,
        contacts: contacts.length,
        priority1: contacts.filter((c) => c.priority === 1).length,
        sentTotal: 34,
        sentToday: todaySent,
        dailyLimit: settings.send.dailyLimit,
        pendingReview: messages.filter((m) => m.status === 'pending').length,
        approvedQueue: messages.filter((m) => m.status === 'approved').length,
        unread: inbound.filter((item) => !item.isRead).length,
        replies: counts.reply || 0,
        bounces: counts.bounce || 0,
        optouts: 2,
        trend,
        recentInbound: inbound.slice(0, 5),
        funnel: [
          { label: '发现商机', value: companies.length },
          { label: '有域名', value: companies.filter((c) => c.domain).length },
          { label: '有可联系邮箱', value: 6 },
          { label: '已发送', value: 5 },
          { label: '已回复', value: 4 },
          { label: '已退订', value: 2 },
        ],
        health: {
          sent30,
          replies30,
          bounces30,
          failed30,
          replyRate: sent30 ? Math.round((replies30 / sent30) * 1000) / 10 : 0,
          bounceRate: sent30 ? Math.round((bounces30 / sent30) * 1000) / 10 : 0,
        },
        sendStatus: {
          pending: messages.filter((m) => m.status === 'pending').length,
          approved: messages.filter((m) => m.status === 'approved').length,
          sending: 0,
          sent: 34,
          failed: 1,
          skipped: 2,
        },
        countries: group('country'),
        natures: group('nature'),
        failures: [{ code: 'smtp:auth', count: 1 }],
      })
    },
    drill: ({ dimension, key }) => {
      const field = dimension === 'nature' ? 'nature' : 'country'
      const rows = companies.filter((company) => (company[field] || '未标注') === key)
      const ids = new Set(rows.map((company) => company.id))
      const sent = messages.filter((m) => ids.has(m.companyId ?? -1) && m.status === 'sent').length
      const replies = inbound.filter((i) => ids.has(i.companyId ?? -1) && i.category === 'reply').length
      const bounces = inbound.filter((i) => ids.has(i.companyId ?? -1) && i.category === 'bounce').length
      return ok<DashboardDrill>({
        dimension,
        key,
        totals: {
          companies: rows.length,
          sent,
          replies,
          bounces,
          replyRate: sent ? Math.round((replies / sent) * 1000) / 10 : 0,
          bounceRate: sent ? Math.round((bounces / sent) * 1000) / 10 : 0,
        },
        companies: rows.map((company) => ({
          id: company.id,
          name: company.name,
          country: company.country,
          nature: company.nature,
          contacts: company.contactCount,
          sent: messages.filter((m) => m.companyId === company.id && m.status === 'sent').length,
          replies: inbound.filter((i) => i.companyId === company.id && i.category === 'reply').length,
          lastSent: company.lastSentAt,
        })),
        messages: messages
          .filter((m) => ids.has(m.companyId ?? -1))
          .slice(0, 20)
          .map((m) => ({
            id: m.id,
            companyName: m.companyName,
            toEmail: m.toEmail,
            status: m.status,
            subject: m.subject,
            createdAt: m.createdAt,
            sentAt: m.sentAt,
            errorCode: m.errorCode,
          })),
      })
    },
  },
  companies: {
    list: (filters: CompanyFilters) => {
      let rows = [...companies]
      const q = (filters.q || '').trim().toLowerCase()
      if (q) {
        rows = rows.filter((row) =>
          [row.name, row.code, row.domain, row.country, row.productDesc].some((value) =>
            value.toLowerCase().includes(q),
          ),
        )
      }
      if (filters.status) rows = rows.filter((row) => row.status === filters.status)
      if (filters.country) rows = rows.filter((row) => row.country === filters.country)
      if (filters.nature) rows = rows.filter((row) => row.nature === filters.nature)
      if (filters.hasDomain === 'yes') rows = rows.filter((row) => Boolean(row.domain))
      if (filters.hasDomain === 'no') rows = rows.filter((row) => !row.domain)
      if (filters.onlyWithContacts) rows = rows.filter((row) => row.contactCount > 0)
      const page = filters.page || 1
      const pageSize = filters.pageSize || 50
      return ok({
        rows: rows.slice((page - 1) * pageSize, page * pageSize),
        total: rows.length,
      })
    },
    create: (patch) => {
      const input = patch as unknown as Partial<CompanyListRow> & { name?: string }
      const name = String(input.name || '').trim()
      if (!name) return fail('公司名不能为空')
      const created: CompanyListRow = {
        id: Math.max(...companies.map((c) => c.id)) + 1,
        code: String(input.code || `M${Date.now().toString().slice(-6)}`),
        name,
        country: String(input.country || ''),
        nature: String(input.nature || ''),
        tier: String(input.tier || ''),
        tickets: null,
        amountUsd: null,
        lastDate: null,
        productDesc: String(input.productDesc || ''),
        domain: String(input.domain || ''),
        domainConfidence: '',
        status: (input.status as CompanyListRow['status']) || 'needs_domain',
        notes: String(input.notes || ''),
        contactCount: 0,
        priority1: 0,
        lastSentAt: null,
      }
      companies.push(created)
      return ok(created)
    },
    facets: () =>
      ok<CompanyFacets>({
        countries: [...new Set(companies.map((c) => c.country))],
        natures: [...new Set(companies.map((c) => c.nature))],
        statuses: [
          { value: 'done', count: 6 },
          { value: 'ready', count: 1 },
          { value: 'no_domain', count: 1 },
          { value: 'excluded', count: 1 },
        ],
        total: companies.length,
      }),
    get: (id) => ok(companies.find((c) => c.id === id)),
    update: (id, patch) => {
      const target = companies.find((c) => c.id === id)
      if (!target) return fail('公司不存在')
      Object.assign(target, patch)
      return ok(target)
    },
    exclude: (id) => {
      const target = companies.find((c) => c.id === id)
      if (!target) return fail('公司不存在')
      target.status = 'excluded'
      target.notes = `${target.notes}；货代/物流，一键排除`
      return ok(target)
    },
    contacts: (id) => ok(contacts.filter((c) => c.companyId === id)),
  },
  contacts: {
    add: (companyId, input) => {
      const email = String(input.email || '').trim().toLowerCase()
      if (!email.includes('@')) return fail('邮箱格式不正确')
      if (contacts.some((item) => item.email === email)) return fail('邮箱已存在')
      const created = mockContact(companyId, input)
      contacts.push(created)
      return ok(created)
    },
    addMany: (companyId, inputs) => {
      const created: ContactRow[] = []
      const errors: string[] = []
      for (const input of inputs) {
        const email = String(input.email || '').trim().toLowerCase()
        if (!email.includes('@')) {
          errors.push(`邮箱格式不正确：${email}`)
          continue
        }
        if (contacts.some((item) => item.email === email)) {
          errors.push(`邮箱已存在：${email}`)
          continue
        }
        const row = mockContact(companyId, input)
        contacts.push(row)
        created.push(row)
      }
      return ok<ContactAddResult>({ added: created.length, skipped: errors.length, errors, contacts: created })
    },
    update: (id, patch) => {
      const target = contacts.find((item) => item.id === id)
      if (!target) return fail('联系人不存在')
      if (patch.name !== undefined) target.name = String(patch.name)
      if (patch.title !== undefined) target.title = String(patch.title)
      if (patch.priority !== undefined) target.priority = Number(patch.priority)
      if (patch.linkedin !== undefined) target.linkedin = String(patch.linkedin)
      if (patch.valid !== undefined) target.valid = Boolean(patch.valid)
      target.hasProcTitle = /procurement|purchas|buyer|sourcing|supply|采购|买手|供应链/i.test(target.title)
      return ok(target)
    },
  },
  templates: {
    list: () => ok(templates),
    preview: (draft) => {
      const input = draft as { segment: 'mining' | 'dealer' | 'cn'; subject: string; body: string }
      const validation = previewOf(input.segment, input.subject, input.body)
      return ok({ subject: validation.previewSubject, body: validation.previewBody, validation })
    },
    save: (patch) => {
      const input = patch as { id: number; name?: string; subject?: string; body?: string; enabled?: boolean }
      const target = templates.find((t) => t.id === Number(input.id))
      if (!target) return fail('模板不存在')
      const next = {
        ...target,
        name: input.name ?? target.name,
        subject: input.subject ?? target.subject,
        body: input.body ?? target.body,
        enabled: input.enabled ?? target.enabled,
      }
      const validation = previewOf(next.segment, next.subject, next.body)
      if (next.enabled && !validation.ok) return fail(validation.errors.join('；'))
      Object.assign(target, next, { version: target.version + 1, updatedAt: iso(new Date()) })
      return ok({ template: target, validation })
    },
    create: (input) => {
      const data = input as { name: string; segment: 'mining' | 'dealer' | 'cn'; subject: string; body: string; enabled?: boolean; active?: boolean }
      const validation = previewOf(data.segment, data.subject, data.body)
      if (data.enabled !== false && !validation.ok) return fail(validation.errors.join('；'))
      if (data.active) {
        for (const tpl of templates) if (tpl.segment === data.segment) tpl.isActive = false
      }
      const template: TemplateRow = {
        id: Math.max(0, ...templates.map((tpl) => tpl.id)) + 1,
        name: data.name,
        segment: data.segment,
        subject: data.subject,
        body: data.body,
        enabled: data.enabled !== false,
        isActive: Boolean(data.active),
        version: 1,
        updatedAt: iso(new Date()),
      }
      templates.push(template)
      return ok({ template, validation })
    },
    activate: (id) => {
      const target = templates.find((tpl) => tpl.id === Number(id))
      if (!target) return fail('模板不存在')
      for (const tpl of templates) if (tpl.segment === target.segment) tpl.isActive = false
      target.isActive = true
      return ok({ template: target, templates })
    },
    testSend: () => ok({ ok: true, detail: '已发送到测试邮箱（演示数据，不会真的发出）' }),
  },
  messages: {
    list: (filters) => {
      let rows = [...messages]
      if (filters.status) rows = rows.filter((row) => row.status === filters.status)
      const q = (filters.q || '').trim().toLowerCase()
      if (q) {
        rows = rows.filter((row) =>
          [row.companyName, row.toEmail, row.subject].some((value) => value.toLowerCase().includes(q)),
        )
      }
      return ok({ rows, total: rows.length })
    },
    counts: () =>
      ok(
        messages.reduce<Record<string, number>>((acc, item) => {
          acc[item.status] = (acc[item.status] || 0) + 1
          return acc
        }, {}),
      ),
    get: (id) => ok(messages.find((m) => m.id === id)),
    update: (id, patch) => {
      const target = messages.find((m) => m.id === id)
      if (!target) return fail('草稿不存在')
      const input = patch as { subject?: string; body?: string }
      if (input.subject !== undefined) target.subject = input.subject
      if (input.body !== undefined) target.body = input.body
      return ok(target)
    },
    approve: (id) => {
      const target = messages.find((m) => m.id === id)
      if (!target) return fail('草稿不存在')
      target.status = 'approved'
      target.approvedAt = iso(new Date())
      return ok(target)
    },
    approveMany: (ids) => {
      let count = 0
      for (const id of ids) {
        const target = messages.find((m) => m.id === id)
        if (target) {
          target.status = 'approved'
          count += 1
        }
      }
      return ok({ count })
    },
    reject: (id) => {
      const target = messages.find((m) => m.id === id)
      if (!target) return fail('草稿不存在')
      target.status = 'skipped'
      return ok(target)
    },
    rerender: (ids) => {
      let updated = 0
      const skipped: { id: number; company: string; reason: string }[] = []
      for (const id of ids) {
        const target = messages.find((m) => m.id === id)
        if (!target) continue
        const template = templates.find((t) => t.segment === target.segment)
        if (!template) {
          skipped.push({ id, company: target.companyName, reason: '模板缺失' })
          continue
        }
        const first = target.toName ? target.toName.split(' ')[0] : 'Purchasing Team'
        target.subject = renderVars(template.subject, { company: target.companyName })
        target.body = makeBody(target.segment, target.companyName, first)
        updated += 1
      }
      return ok({ updated, skipped })
    },
    generate: () => {
      const generated: MessageRow[] = [
        message(2, 5, 'mining', 'approved'),
        message(8, 19, 'cn', 'pending'),
      ]
      messages.push(...generated)
      return ok<GenerateResult>({
        created: generated.length,
        autoApproved: 1,
        pending: 1,
        messageIds: [],
        skipped: [{ email: '', company: 'Richchem Sarl', reason: '没有可用域名' }],
      })
    },
    precheck: (ids) => {
      const rows = messages.filter((m) => ids.includes(m.id))
      const items = rows.map((row) => {
        const result = policyFor(row)
        return {
          id: row.id,
          toEmail: row.toEmail,
          companyName: row.companyName,
          subject: row.subject,
          status: row.status,
          blockers: result.blockers,
          warnings: result.warnings,
        }
      })
      const sendable = items.filter((item) => item.blockers.length === 0).length
      return ok<PrecheckResult>({
        items,
        summary: {
          total: items.length,
          sendable,
          blocked: items.length - sendable,
          warned: items.filter((item) => item.warnings.length > 0).length,
          todaySent,
          dailyLimit: settings.send.dailyLimit,
          remaining: Math.max(0, settings.send.dailyLimit - todaySent),
        },
      })
    },
    send: ({ ids }) => {
      const jobId = `mock-${Date.now()}`
      const targets = messages.filter((m) => ids.includes(m.id) && m.status !== 'sent')
      let index = 0
      const total = targets.length
      const step = () => {
        if (index >= targets.length) {
          const summary: SendSummary = {
            jobId,
            sent: total,
            failed: 0,
            blocked: 0,
            cancelled: false,
            message: `成功 ${total} · 失败 0 · 拦截 0`,
          }
          emit('event:send-done', summary)
          emit('event:unread', inbound.filter((item) => !item.isRead).length)
          return
        }
        const target = targets[index]
        const progress: SendProgressItem = {
          jobId,
          index: index + 1,
          total,
          id: target.id,
          toEmail: target.toEmail,
          companyName: target.companyName,
          status: 'sending',
        }
        emit('event:send-progress', progress)
        setTimeout(() => {
          target.status = 'sent'
          target.sentAt = iso(new Date())
          emit('event:send-progress', { ...progress, status: 'sent' })
          index += 1
          setTimeout(step, 500)
        }, 650)
      }
      setTimeout(step, 500)
      return ok({ jobId, total })
    },
    cancel: () => ok(true),
  },
  inbox: {
    list: (filters) => {
      let rows = [...inbound]
      if (filters.category) rows = rows.filter((item) => item.category === filters.category)
      if (filters.unreadOnly) rows = rows.filter((item) => !item.isRead)
      const q = (filters.q || '').trim().toLowerCase()
      if (q) {
        rows = rows.filter((item) =>
          [item.subject, item.fromEmail, item.fromName, item.snippet].some((value) =>
            value.toLowerCase().includes(q),
          ),
        )
      }
      rows.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      return ok({ rows, total: rows.length })
    },
    get: (id) => ok(inbound.find((item) => item.id === id)),
    markRead: (id, read) => {
      const target = inbound.find((item) => item.id === id)
      if (target) target.isRead = read
      const unread = inbound.filter((item) => !item.isRead).length
      emit('event:unread', unread)
      return ok(unread)
    },
    markAllRead: () => {
      let changed = 0
      for (const item of inbound) {
        if (!item.isRead) {
          item.isRead = true
          changed += 1
        }
      }
      emit('event:unread', 0)
      return ok({ changed })
    },
    unread: () => ok(inbound.filter((item) => !item.isRead).length),
    counts: () =>
      ok(
        inbound.reduce<Record<string, number>>(
          (acc, item) => {
            acc[item.category] = (acc[item.category] || 0) + 1
            acc.all = (acc.all || 0) + 1
            return acc
          },
          { unread: inbound.filter((item) => !item.isRead).length },
        ),
      ),
    optout: (email) => {
      for (const item of inbound) {
        if (item.fromEmail === email) item.isRead = true
      }
      return ok({ ok: true })
    },
    sync: () => {
      const result: SyncResult = {
        ok: true,
        fetched: 8,
        added: 0,
        replies: 0,
        bounces: 0,
        unsubscribes: 0,
        auto: 0,
        detail: '已是最新（演示数据）',
        finishedAt: iso(new Date()),
        newItems: [],
      }
      emit('event:sync-state', {
        running: false,
        lastRun: result.finishedAt,
        detail: result.detail,
        ok: true,
      })
      return ok(result)
    },
  },
  schedules: {
    list: () => ok(scheduleOverview()),
    save: (payload) => {
      const target = mockSchedules.find((item) => item.id === payload.id)
      if (!target) return fail('任务不存在')
      if (payload.name !== undefined) target.name = payload.name
      if (payload.spec !== undefined) target.spec = payload.spec
      if (payload.enabled !== undefined) target.enabled = payload.enabled
      target.updatedAt = iso(new Date())
      return ok(scheduleOverview())
    },
    run: (id) => {
      const target = mockSchedules.find((item) => item.id === id)
      if (!target) return fail('任务不存在')
      const started = new Date()
      const finished = new Date(started.getTime() + 2400)
      const run: JobRunRow = {
        id: ++mockRunSeq,
        scheduleId: id,
        kind: target.kind,
        trigger: 'manual',
        startedAt: iso(started),
        finishedAt: iso(finished),
        status: 'success',
        detail: target.kind === 'send' ? '演示：已发送 2 封' : '演示：日报已生成',
        durationMs: 2400,
      }
      mockRuns = [run, ...mockRuns]
      target.lastRun = run.finishedAt
      target.lastStatus = 'success'
      target.lastDetail = run.detail
      target.failCount = 0
      emit('event:schedule-changed', { scheduleId: id, status: 'success', detail: run.detail })
      return ok({ run, overview: scheduleOverview() })
    },
    enablePipeline: () => {
      const customs = mockSchedules.find((item) => item.kind === 'customs')
      const send = mockSchedules.find((item) => item.kind === 'send')
      if (!customs || !send) return fail('内置任务缺失，请重启应用')
      customs.enabled = true
      customs.spec = {
        ...customs.spec,
        customs: {
          hsCode: customs.spec.customs?.hsCode || '29309020',
          countryCode: customs.spec.customs?.countryCode || '',
          months: customs.spec.customs?.months || 12,
          maxBuyers: customs.spec.customs?.maxBuyers || 5,
          autoSend: true,
          maxSends: customs.spec.customs?.maxSends || 5,
        },
      }
      send.enabled = true
      settings.inbox.autoSync = true
      settings.inbox.syncIntervalMinutes = 5
      return ok({ ok: true, blockers: [], overview: scheduleOverview() })
    },
    history: (payload) =>
      ok(
        mockRuns
          .filter((run) => !payload?.scheduleId || run.scheduleId === payload.scheduleId)
          .slice(0, payload?.limit ?? 30),
      ),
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
