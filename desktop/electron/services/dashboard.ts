import type { Database } from '../db'
import type {
  DashboardBreakdownRow,
  DashboardDrill,
  DashboardSendStatus,
  DashboardStats,
  DashboardTrendPoint,
  DrillDimension,
  DrillMessageRow,
} from '../shared/types'
import { localDateKey } from '../shared/util'
import { listInbound, unreadCount } from '../repos/inbox'
import { todayCounter } from '../repos/messages'
import type { SettingsService } from './settings'

const TREND_DAYS = 30

interface CompanyBase {
  id: number
  name: string
  country: string
  nature: string
}

interface AggregateMaps {
  contacts: Map<number, number>
  sent: Map<number, number>
  replies: Map<number, number>
  bounces: Map<number, number>
  lastSent: Map<number, string>
}

function scalar(db: Database, sql: string, ...params: unknown[]): number {
  return db.prepare(sql).get<{ n: number }>(...params)?.n ?? 0
}

function rate(part: number, total: number): number {
  if (!total) return 0
  return Math.round((part / total) * 1000) / 10
}

/** 台账里的 nature 常夹带货描（如 "PAX·经销商"），下钻前先归一到稳定分类。 */
export function natureGroup(value: string): string {
  const n = String(value || '').toLowerCase()
  if (n.includes('中资')) return '中资集团'
  if (['矿山', '矿业', '矿', 'mine', 'mining'].some((keyword) => n.includes(keyword))) return '矿山'
  if (['经销', '贸易', '分销', 'dealer', 'distributor'].some((keyword) => n.includes(keyword))) return '经销商'
  if (!n.trim() || n.includes('待核实')) return '待核实'
  return '其他'
}

function aggregateMaps(db: Database): AggregateMaps {
  const toMap = (rows: { id: number; n: number }[]) =>
    new Map(rows.map((row) => [Number(row.id), Number(row.n)]))
  const contacts = toMap(
    db
      .prepare('SELECT company_id AS id, COUNT(*) AS n FROM contacts WHERE valid = 1 GROUP BY company_id')
      .all<{ id: number; n: number }>(),
  )
  const sent = toMap(
    db
      .prepare("SELECT company_id AS id, COUNT(*) AS n FROM messages WHERE status = 'sent' GROUP BY company_id")
      .all<{ id: number; n: number }>(),
  )
  const replies = toMap(
    db
      .prepare("SELECT company_id AS id, COUNT(*) AS n FROM inbound WHERE category = 'reply' GROUP BY company_id")
      .all<{ id: number; n: number }>(),
  )
  const bounces = toMap(
    db
      .prepare("SELECT company_id AS id, COUNT(*) AS n FROM inbound WHERE category = 'bounce' GROUP BY company_id")
      .all<{ id: number; n: number }>(),
  )
  const lastSent = new Map(
    db
      .prepare(
        "SELECT company_id AS id, MAX(sent_at) AS last FROM messages WHERE status = 'sent' AND company_id IS NOT NULL GROUP BY company_id",
      )
      .all<{ id: number; last: string }>()
      .map((row) => [Number(row.id), row.last]),
  )
  return { contacts, sent, replies, bounces, lastSent }
}

function keyOf(company: CompanyBase, dimension: DrillDimension): string {
  if (dimension === 'country') return company.country || '未标注'
  return natureGroup(company.nature)
}

function breakdown(
  db: Database,
  dimension: DrillDimension,
  companies: CompanyBase[],
  maps: AggregateMaps,
): DashboardBreakdownRow[] {
  const groups = new Map<
    string,
    { companies: number; contacts: number; sent: number; replies: number; bounces: number }
  >()
  for (const company of companies) {
    const key = keyOf(company, dimension)
    const current = groups.get(key) ?? { companies: 0, contacts: 0, sent: 0, replies: 0, bounces: 0 }
    current.companies += 1
    current.contacts += maps.contacts.get(company.id) ?? 0
    current.sent += maps.sent.get(company.id) ?? 0
    current.replies += maps.replies.get(company.id) ?? 0
    current.bounces += maps.bounces.get(company.id) ?? 0
    groups.set(key, current)
  }
  return [...groups.entries()]
    .map(([key, value]) => ({
      key,
      ...value,
      replyRate: rate(value.replies, value.sent),
      bounceRate: rate(value.bounces, value.sent),
    }))
    .sort((a, b) => b.companies - a.companies || a.key.localeCompare(b.key, 'zh-CN'))
}

function trend(db: Database): DashboardTrendPoint[] {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (TREND_DAYS - 1))
  const startIso = start.toISOString()

  const sent = db
    .prepare(
      `SELECT date(created_at, 'localtime') AS day, COUNT(*) AS n
       FROM send_log WHERE status = 'sent' AND created_at >= ? GROUP BY day`,
    )
    .all<{ day: string; n: number }>(startIso)
  const failed = db
    .prepare(
      `SELECT date(created_at, 'localtime') AS day, COUNT(*) AS n
       FROM send_log WHERE status = 'failed' AND created_at >= ? GROUP BY day`,
    )
    .all<{ day: string; n: number }>(startIso)
  const replies = db
    .prepare(
      `SELECT date(received_at, 'localtime') AS day, COUNT(*) AS n
       FROM inbound WHERE category = 'reply' AND received_at >= ? GROUP BY day`,
    )
    .all<{ day: string; n: number }>(startIso)
  const bounces = db
    .prepare(
      `SELECT date(received_at, 'localtime') AS day, COUNT(*) AS n
       FROM inbound WHERE category = 'bounce' AND received_at >= ? GROUP BY day`,
    )
    .all<{ day: string; n: number }>(startIso)

  const toMap = (rows: { day: string; n: number }[]) =>
    new Map(rows.map((row) => [row.day, Number(row.n)]))
  const sentMap = toMap(sent)
  const failedMap = toMap(failed)
  const replyMap = toMap(replies)
  const bounceMap = toMap(bounces)

  const points: DashboardTrendPoint[] = []
  for (let offset = TREND_DAYS - 1; offset >= 0; offset -= 1) {
    const date = new Date()
    date.setDate(date.getDate() - offset)
    const day = localDateKey(date)
    points.push({
      day,
      sent: sentMap.get(day) ?? 0,
      replies: replyMap.get(day) ?? 0,
      bounces: bounceMap.get(day) ?? 0,
      failed: failedMap.get(day) ?? 0,
    })
  }
  return points
}

function sendStatus(db: Database): DashboardSendStatus {
  const rows = db
    .prepare('SELECT status, COUNT(*) AS n FROM messages GROUP BY status')
    .all<{ status: string; n: number }>()
  const map = new Map(rows.map((row) => [row.status, Number(row.n)]))
  return {
    pending: map.get('pending') ?? 0,
    approved: map.get('approved') ?? 0,
    sending: map.get('sending') ?? 0,
    sent: map.get('sent') ?? 0,
    failed: map.get('failed') ?? 0,
    skipped: map.get('skipped') ?? 0,
  }
}

export function dashboardStats(db: Database, settings: SettingsService): DashboardStats {
  const send = settings.send()
  const day = localDateKey()
  const counter = todayCounter(db, day)

  const companyBases = db
    .prepare('SELECT id, name, country, nature FROM companies')
    .all<CompanyBase>()
  const maps = aggregateMaps(db)

  const companies = companyBases.length
  const companiesWithDomain = scalar(db, "SELECT COUNT(*) AS n FROM companies WHERE domain <> ''")
  const companiesExcluded = scalar(db, "SELECT COUNT(*) AS n FROM companies WHERE status = 'excluded'")
  const contacts = scalar(db, 'SELECT COUNT(*) AS n FROM contacts WHERE valid = 1')
  const priority1 = scalar(db, 'SELECT COUNT(*) AS n FROM contacts WHERE valid = 1 AND priority = 1')
  const sentTotal = scalar(db, "SELECT COUNT(*) AS n FROM send_log WHERE status = 'sent'")
  const pendingReview = scalar(db, "SELECT COUNT(*) AS n FROM messages WHERE status = 'pending'")
  const approvedQueue = scalar(db, "SELECT COUNT(*) AS n FROM messages WHERE status = 'approved'")
  const unread = unreadCount(db)
  const replies = scalar(db, "SELECT COUNT(*) AS n FROM inbound WHERE category = 'reply'")
  const bounces = scalar(db, "SELECT COUNT(*) AS n FROM inbound WHERE category = 'bounce'")
  const optouts = scalar(db, 'SELECT COUNT(*) AS n FROM optouts')

  const companiesWithContacts = scalar(
    db,
    'SELECT COUNT(DISTINCT company_id) AS n FROM contacts WHERE valid = 1',
  )
  const companiesSent = scalar(db, "SELECT COUNT(DISTINCT company_id) AS n FROM messages WHERE status = 'sent'")
  const companiesReplied = scalar(db, "SELECT COUNT(DISTINCT company_id) AS n FROM inbound WHERE category = 'reply'")

  const recentInbound = listInbound(db, { pageSize: 5 }).rows
  const trendPoints = trend(db)
  const sent30 = trendPoints.reduce((sum, point) => sum + point.sent, 0)
  const replies30 = trendPoints.reduce((sum, point) => sum + point.replies, 0)
  const bounces30 = trendPoints.reduce((sum, point) => sum + point.bounces, 0)
  const failed30 = trendPoints.reduce((sum, point) => sum + point.failed, 0)

  const failures = db
    .prepare(
      `SELECT CASE WHEN error_code = '' THEN 'unknown' ELSE error_code END AS code, COUNT(*) AS count
       FROM messages WHERE status = 'failed' GROUP BY code ORDER BY count DESC LIMIT 6`,
    )
    .all<{ code: string; count: number }>()

  return {
    companies,
    companiesWithDomain,
    companiesExcluded,
    contacts,
    priority1,
    sentTotal,
    sentToday: counter.sent,
    dailyLimit: send.dailyLimit,
    pendingReview,
    approvedQueue,
    unread,
    replies,
    bounces,
    optouts,
    trend: trendPoints,
    recentInbound,
    funnel: [
      { label: '发现商机', value: companies },
      { label: '有域名', value: companiesWithDomain },
      { label: '有可联系邮箱', value: companiesWithContacts },
      { label: '已发送', value: companiesSent },
      { label: '已回复', value: companiesReplied },
      { label: '已退订', value: optouts },
    ],
    health: {
      sent30,
      replies30,
      bounces30,
      failed30,
      replyRate: rate(replies30, sent30),
      bounceRate: rate(bounces30, sent30),
    },
    sendStatus: sendStatus(db),
    countries: breakdown(db, 'country', companyBases, maps),
    natures: breakdown(db, 'nature', companyBases, maps),
    failures,
  }
}

export function dashboardDrill(
  db: Database,
  dimension: DrillDimension,
  key: string,
  limit = 50,
): DashboardDrill {
  const safeLimit = Math.min(200, Math.max(1, Math.round(limit) || 50))
  const companyBases = db
    .prepare('SELECT id, name, country, nature FROM companies')
    .all<CompanyBase>()
  const maps = aggregateMaps(db)
  const inGroup = companyBases.filter((company) => keyOf(company, dimension) === key)
  const ids = inGroup.map((company) => company.id)

  const companies = inGroup
    .map((company) => ({
      id: company.id,
      name: company.name,
      country: company.country,
      nature: company.nature,
      contacts: maps.contacts.get(company.id) ?? 0,
      sent: maps.sent.get(company.id) ?? 0,
      replies: maps.replies.get(company.id) ?? 0,
      lastSent: maps.lastSent.get(company.id) ?? null,
    }))
    .sort((a, b) => b.sent - a.sent || b.contacts - a.contacts || a.name.localeCompare(b.name, 'zh-CN'))
    .slice(0, safeLimit)

  const messages: DrillMessageRow[] = ids.length
    ? db
        .prepare(
          `SELECT m.id AS id, m.company_name AS companyName, m.to_email AS toEmail, m.status AS status,
                  m.subject AS subject, m.created_at AS createdAt, m.sent_at AS sentAt, m.error_code AS errorCode
           FROM messages m
           WHERE m.company_id IN (${ids.map(() => '?').join(',')})
           ORDER BY m.id DESC LIMIT 20`,
        )
        .all<DrillMessageRow>(...ids)
    : []

  const aggregate = breakdown(db, dimension, companyBases, maps).find((row) => row.key === key)
  return {
    dimension,
    key,
    totals: {
      companies: inGroup.length,
      sent: inGroup.reduce((sum, company) => sum + (maps.sent.get(company.id) ?? 0), 0),
      replies: inGroup.reduce((sum, company) => sum + (maps.replies.get(company.id) ?? 0), 0),
      bounces: inGroup.reduce((sum, company) => sum + (maps.bounces.get(company.id) ?? 0), 0),
      replyRate: aggregate?.replyRate ?? 0,
      bounceRate: aggregate?.bounceRate ?? 0,
    },
    companies,
    messages,
  }
}
