export const APP_NAME = '商机运营台'
export const APP_SUBTITLE = 'XANTHATE LEAD OPS'
export const APP_ID = 'com.greentag.leadops'

export const COMPANY_STATUSES = [
  'needs_domain',
  'ready',
  'mining',
  'done',
  'no_domain',
  'portal_only',
  'excluded',
] as const

export type CompanyStatus = (typeof COMPANY_STATUSES)[number]
export type MessageStatus = 'pending' | 'approved' | 'sending' | 'sent' | 'failed' | 'skipped'
export type Segment = 'mining' | 'dealer' | 'cn'
export type InboundCategory = 'reply' | 'bounce' | 'unsubscribe' | 'auto'

export const STATUS_LABEL: Record<string, string> = {
  needs_domain: '待补域名',
  ready: '待补邮箱',
  mining: '补邮箱中',
  done: '邮箱已补',
  no_domain: '无官网',
  portal_only: '走门户',
  excluded: '已排除',
}

export const STATUS_TONE: Record<string, string> = {
  needs_domain: 'warn',
  ready: 'info',
  mining: 'info',
  done: 'ok',
  no_domain: 'muted',
  portal_only: 'muted',
  excluded: 'muted',
}

export const MESSAGE_STATUS_LABEL: Record<string, string> = {
  pending: '待审',
  approved: '已通过',
  sending: '发送中',
  sent: '已发送',
  failed: '失败',
  skipped: '已跳过',
}

export const MESSAGE_STATUS_TONE: Record<string, string> = {
  pending: 'warn',
  approved: 'info',
  sending: 'info',
  sent: 'ok',
  failed: 'danger',
  skipped: 'muted',
}

export const CATEGORY_LABEL: Record<string, string> = {
  reply: '回复',
  bounce: '退信',
  unsubscribe: '退订',
  auto: '自动回复',
}

export const CATEGORY_TONE: Record<string, string> = {
  reply: 'ok',
  bounce: 'danger',
  unsubscribe: 'warn',
  auto: 'muted',
}

export const SEGMENT_LABEL: Record<string, string> = {
  mining: '矿山',
  dealer: '经销商',
  cn: '中资中文',
}

export const TIER_LABEL: Record<string, string> = {
  conservative: '保守',
  balanced: '平衡',
  aggressive: '激进',
}

/** 中资集团总部域名：只放集团总部，海外子公司仍走英文。 */
export const CN_DOMAINS = new Set([
  'zijinmining.com',
  'norinmining.com',
  'sdhjgf.com.cn',
  'chinalco.com.cn',
  'minmetals.com.cn',
])

export const TEMPLATE_VARS = [
  'first',
  'company',
  'country',
  'spec_line',
  'sender_name',
  'sender_title',
  'sender_company',
  'sender_address',
  'sender_phone',
  'sender_email',
] as const

export type TemplateVar = (typeof TEMPLATE_VARS)[number]

export const DEFAULT_SEND = {
  dailyLimit: 30,
  domainLimit: 30,
  intervalSeconds: 120,
  windowStart: '09:00',
  windowEnd: '17:30',
  weekdaysOnly: true,
}

export const PROVIDER_PRESETS = [
  {
    id: 'tencent',
    label: '腾讯企业邮',
    smtpHost: 'smtp.exmail.qq.com',
    smtpPort: 465,
    imapHost: 'imap.exmail.qq.com',
    imapPort: 993,
  },
  {
    id: 'aliyun',
    label: '阿里企业邮',
    smtpHost: 'smtp.qiye.aliyun.com',
    smtpPort: 465,
    imapHost: 'imap.qiye.aliyun.com',
    imapPort: 993,
  },
  {
    id: 'netease',
    label: '网易企业邮',
    smtpHost: 'smtp.qiye.163.com',
    smtpPort: 465,
    imapHost: 'imap.qiye.163.com',
    imapPort: 993,
  },
  {
    id: 'google',
    label: 'Google Workspace',
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    imapHost: 'imap.gmail.com',
    imapPort: 993,
  },
  {
    id: 'custom',
    label: '自定义',
    smtpHost: '',
    smtpPort: 465,
    imapHost: '',
    imapPort: 993,
  },
] as const

export const UNSUBSCRIBE_KEYWORDS = [
  'unsubscribe',
  'remove me',
  'opt out',
  '退订',
  '取消订阅',
  '不要再发',
]

export const AUTO_REPLY_KEYWORDS = [
  'out of office',
  'automatic reply',
  'auto-reply',
  'autoreply',
  '自动回复',
  '休假',
  'annual leave',
]

export const BOUNCE_SENDERS = ['mailer-daemon', 'postmaster']

export const BOUNCE_SUBJECTS = [
  'undelivered',
  'delivery status notification',
  'returned mail',
  'delivery failure',
  '退信',
]

export const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/
