import { BrowserWindow, session } from 'electron'
import { logger } from '../logger'
import { normalizeDomain } from '../shared/util'
import {
  DEFAULT_API_BASE,
  loginWithPassword,
  tokenExpiryMs,
  YichayunLoginError,
} from './yichayunLogin'
import type {
  CustomsBuyerRow,
  CustomsAuthStatus,
  CustomsQueryInput,
  CustomsQueryResult,
} from '../shared/types'

const PARTITION = 'persist:tradeai'
const HOME_URL = 'https://g3.trade-ai.com/'
const API_BASE = DEFAULT_API_BASE
const PAGE_SIZE = 100
const MAX_PAGES = 12
const MAX_LIMIT = 1000
/** token 快过期就提前换新的，避免刚好在请求途中失效。 */
const TOKEN_REFRESH_SKEW_MS = 60_000
const TRADEAI_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36 LeadOps/0.2'

export class TradeAiAuthError extends Error {}

export interface TradeAiAccount {
  user: string
  password: string
  /** 关闭后不再用保存的账号自动登录，只认手动登录窗的会话 */
  autoLogin: boolean
}

export interface TradeAiOptions {
  token?: string
  apiBase?: string
  /** 每次用的时候现读设置：设置里改了账号密码，不用重启服务。 */
  account?: () => TradeAiAccount
}

/** 日志和界面里只显示打码后的账号。 */
export function maskAccount(user: string): string {
  const text = String(user || '').trim()
  if (!text) return ''
  if (text.includes('@')) {
    const [local, domain] = text.split('@')
    return `${local.slice(0, 1)}***@${domain}`
  }
  if (/^\d{7,}$/.test(text)) return `${text.slice(0, 3)}****${text.slice(-2)}`
  if (text.length <= 4) return `${text.slice(0, 1)}***`
  return `${text.slice(0, 3)}***${text.slice(-1)}`
}

interface RawRecord {
  merchantId?: string | number
  merchantName?: string
  name?: string
  companyName?: string
  countryName?: string
  country?: string
  destinationCountryName?: string
  count?: number
  tradeCount?: number
  tickets?: number
  valueSum?: number
  amountUsd?: number
  amount?: number
  latestDate?: string
  lastDate?: string
  queryDate?: string
}

interface CustomsQuery {
  hsCode: string
  countryCode: string
  dateFrom: string
  dateTo: string
  limit: number
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function cleanDate(value: string): string {
  const text = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('日期格式应为 YYYY-MM-DD')
  return text
}

function normalizeQuery(input: CustomsQueryInput): CustomsQuery {
  const hsCode = String(input.hsCode || '').replace(/\D/g, '')
  if (hsCode.length < 6 || hsCode.length > 10) throw new Error('HS 编码应为 6–10 位数字')
  const countryCode = String(input.countryCode || '').trim().toUpperCase()
  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) throw new Error('国家代码应为两位字母，如 PE / CL / US')
  const dateFrom = cleanDate(input.dateFrom)
  const dateTo = cleanDate(input.dateTo)
  if (dateFrom > dateTo) throw new Error('开始日期不能晚于结束日期')
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.round(Number(input.limit) || 300)))
  return { hsCode, countryCode, dateFrom, dateTo, limit }
}

/** 易查云采购商聚合查询的请求体（从站点 global-trade 前端契约还原）。 */
export function buildBuyerQuery(
  query: CustomsQueryInput,
  current = 1,
  pageSize = PAGE_SIZE,
): Record<string, unknown> {
  const normalized = normalizeQuery(query)
  const conditionList: Record<string, unknown>[] = [
    { type: 4, field: 'hs_code', content: [normalized.hsCode] },
    { type: 2, field: 'query_date', content: [normalized.dateFrom, normalized.dateTo] },
  ]
  if (normalized.countryCode) {
    conditionList.push({
      type: 1,
      field: 'destination_country_code',
      content: [normalized.countryCode],
    })
  }
  return {
    conditionList,
    dataType: '02',
    fieldAssociation: 1,
    preciseFilter: false,
    merchantType: 1,
    current,
    pageSize,
    sortField: 'valueSum',
    order: 'desc',
  }
}

function recordName(record: RawRecord): string {
  return String(record.merchantName ?? record.name ?? record.companyName ?? '').trim()
}

const COUNTRY_CN: Record<string, string> = {
  mexico: '墨西哥',
  peru: '秘鲁',
  chile: '智利',
  brazil: '巴西',
  argentina: '阿根廷',
  colombia: '哥伦比亚',
  ecuador: '厄瓜多尔',
  bolivia: '玻利维亚',
  canada: '加拿大',
  'united states': '美国',
  usa: '美国',
  australia: '澳大利亚',
  'south africa': '南非',
  ghana: '加纳',
  tanzania: '坦桑尼亚',
  'democratic republic of the congo': '刚果金',
  'dr congo': '刚果金',
  congo: '刚果布',
  zambia: '赞比亚',
  zimbabwe: '津巴布韦',
  indonesia: '印度尼西亚',
  philippines: '菲律宾',
  vietnam: '越南',
  india: '印度',
  turkey: '土耳其',
  russia: '俄罗斯',
  kazakhstan: '哈萨克斯坦',
  uzbekistan: '乌兹别克斯坦',
  mongolia: '蒙古',
  'saudi arabia': '沙特阿拉伯',
  'united arab emirates': '阿联酋',
  germany: '德国',
  spain: '西班牙',
  poland: '波兰',
  bulgaria: '保加利亚',
  'taiwan, province of china': '中国台湾',
  taiwan: '中国台湾',
  china: '中国',
  japan: '日本',
  'south korea': '韩国',
  malaysia: '马来西亚',
  thailand: '泰国',
  myanmar: '缅甸',
  laos: '老挝',
  'papua new guinea': '巴布亚新几内亚',
  'new caledonia': '新喀里多尼亚',
  serbia: '塞尔维亚',
  finland: '芬兰',
  sweden: '瑞典',
  norway: '挪威',
  'united kingdom': '英国',
  france: '法国',
  italy: '意大利',
  netherlands: '荷兰',
  belgium: '比利时',
  switzerland: '瑞士',
  austria: '奥地利',
  ukraine: '乌克兰',
  georgia: '格鲁吉亚',
  armenia: '亚美尼亚',
  kyrgyzstan: '吉尔吉斯斯坦',
  tajikistan: '塔吉克斯坦',
  iran: '伊朗',
  iraq: '伊拉克',
  pakistan: '巴基斯坦',
  bangladesh: '孟加拉国',
  'sri lanka': '斯里兰卡',
  nigeria: '尼日利亚',
  kenya: '肯尼亚',
  ethiopia: '埃塞俄比亚',
  egypt: '埃及',
  morocco: '摩洛哥',
  algeria: '阿尔及利亚',
  tunisia: '突尼斯',
  namibia: '纳米比亚',
  botswana: '博茨瓦纳',
  mozambique: '莫桑比克',
  madagascar: '马达加斯加',
}

function countryCn(value: string): string {
  const text = String(value || '').trim()
  if (!text) return ''
  return COUNTRY_CN[text.toLowerCase()] || text
}

function recordCountry(record: RawRecord): string {
  return countryCn(
    String(record.countryName ?? record.country ?? record.destinationCountryName ?? ''),
  )
}

/** 兼容采购商聚合和贸易明细两种响应字段，供单测和兜底复用。 */
export function normalizeBuyerRows(records: RawRecord[], fallbackCountry = ''): CustomsBuyerRow[] {
  const rows: CustomsBuyerRow[] = []
  for (const record of records) {
    const name = recordName(record)
    if (!name) continue
    const country = recordCountry(record) || fallbackCountry
    const count = Number(record.count ?? record.tradeCount ?? record.tickets ?? 0)
    const amountUsd = Number(record.valueSum ?? record.amountUsd ?? record.amount ?? 0)
    const lastDate = String(record.latestDate ?? record.lastDate ?? record.queryDate ?? '').trim()
    rows.push({
      merchantId: String(record.merchantId ?? ''),
      name,
      country,
      count: Number.isFinite(count) ? count : 0,
      amountUsd: Number.isFinite(amountUsd) ? amountUsd : 0,
      lastDate,
    })
  }
  return rows
}

function extractRecords(payload: Record<string, unknown>): RawRecord[] {
  const data = (payload.data ?? payload) as Record<string, unknown>
  const records = data.records ?? data.list ?? data.result
  return Array.isArray(records) ? (records as RawRecord[]) : []
}

function extractTotal(payload: Record<string, unknown>, fallback: number): number {
  const data = (payload.data ?? payload) as Record<string, unknown>
  const total = Number(data.total ?? payload.total ?? fallback)
  return Number.isFinite(total) ? total : fallback
}

export class TradeAiService {
  private win: BrowserWindow | null = null
  private token = ''
  private tokenExpiresAt = 0
  private tokenSource: CustomsAuthStatus['mode'] = 'none'
  private apiBase: string
  private accountProvider: (() => TradeAiAccount) | null
  private loginPromise: Promise<string> | null = null
  /** 退出登录会让在途的自动登录结果失效，避免刚退出又被写回 token。 */
  private authGeneration = 0

  constructor(options: TradeAiOptions = {}) {
    this.token = options.token || ''
    this.tokenExpiresAt = this.token ? tokenExpiryMs(this.token) : 0
    this.tokenSource = this.token ? 'session' : 'none'
    this.apiBase = options.apiBase || API_BASE
    this.accountProvider = options.account || null
  }
  private loginResolve: ((value: boolean) => void) | null = null
  private loginTimer: NodeJS.Timeout | null = null
  private loginTimeout: NodeJS.Timeout | null = null

  /** 每次现读设置：账号密码改了以后不需要重建服务。 */
  private account(): TradeAiAccount {
    try {
      const value = this.accountProvider?.()
      return {
        user: String(value?.user || '').trim(),
        password: String(value?.password || ''),
        autoLogin: value?.autoLogin !== false,
      }
    } catch {
      return { user: '', password: '', autoLogin: false }
    }
  }

  private tokenFresh(): boolean {
    if (!this.token) return false
    if (!this.tokenExpiresAt) return true
    return this.tokenExpiresAt - TOKEN_REFRESH_SKEW_MS > Date.now()
  }

  private snapshot(extra: Partial<CustomsAuthStatus> = {}): CustomsAuthStatus {
    const account = this.account()
    return {
      loggedIn: Boolean(this.token),
      checkedAt: new Date().toISOString(),
      mode: this.tokenSource,
      user: account.user,
      accountConfigured: Boolean(account.user && account.password),
      autoLogin: account.autoLogin,
      ...(this.tokenExpiresAt ? { expiresAt: new Date(this.tokenExpiresAt).toISOString() } : {}),
      ...extra,
    }
  }

  async status(): Promise<CustomsAuthStatus> {
    if (this.tokenFresh()) return this.snapshot()
    this.token = ''
    this.tokenExpiresAt = 0
    this.tokenSource = 'none'

    const account = this.account()
    if (account.user && account.password && account.autoLogin) {
      try {
        await this.signInWithAccount()
        return this.snapshot()
      } catch (error) {
        return this.snapshot({
          loggedIn: false,
          mode: 'none',
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    try {
      const token = await this.readToken()
      if (token) this.acceptToken(token, 'session')
    } catch {
      /* 未登录/页面未加载完都按未登录处理 */
    }
    return this.snapshot()
  }

  async login(): Promise<boolean> {
    const current = await this.status()
    if (current.loggedIn) return true
    this.openWindow(true).focus()
    return new Promise<boolean>((resolve) => {
      const finish = (value: boolean): void => {
        if (!this.loginResolve) return
        this.loginResolve = null
        if (this.loginTimer) clearInterval(this.loginTimer)
        if (this.loginTimeout) clearTimeout(this.loginTimeout)
        this.loginTimer = null
        this.loginTimeout = null
        resolve(value)
      }
      this.loginResolve = finish
      this.loginTimer = setInterval(() => {
        void this.checkLogin(finish)
      }, 1500)
      this.loginTimeout = setTimeout(() => finish(false), 5 * 60 * 1000)
      void this.checkLogin(finish)
    })
  }

  /** 用保存的账号强制换一次新 token（「验证账号」「重新开启自动登录」用）。 */
  async autoLogin(): Promise<CustomsAuthStatus> {
    const account = this.account()
    if (!account.user || !account.password) {
      throw new TradeAiAuthError('还没有保存易查云账号密码')
    }
    await this.signInWithAccount()
    return this.snapshot()
  }

  /** 用给定账号密码登录一次（先验证再保存），成功后 token 直接可用。 */
  async signIn(user: string, password: string): Promise<CustomsAuthStatus> {
    const account = String(user || '').trim()
    if (!account) throw new TradeAiAuthError('易查云账号不能为空')
    if (!String(password || '')) throw new TradeAiAuthError('易查云密码不能为空')
    await this.loginAndStore(account, String(password))
    return this.snapshot({ user: account, mode: 'account' })
  }

  private async signInWithAccount(): Promise<string> {
    const account = this.account()
    if (!account.user || !account.password) {
      throw new TradeAiAuthError('还没有保存易查云账号密码')
    }
    return this.loginAndStore(account.user, account.password)
  }

  /** 并发调用只发一次登录请求，避免多个页面同时刷新时重复登录。 */
  private loginAndStore(user: string, password: string): Promise<string> {
    if (!this.loginPromise) {
      const generation = this.authGeneration
      this.loginPromise = loginWithPassword(user, password, { apiBase: this.apiBase })
        .then((result) => {
          if (generation !== this.authGeneration) return result.token
          this.acceptToken(result.token, 'account')
          logger.info('易查云已用账号自动登录', { user: maskAccount(user) })
          return result.token
        })
        .catch((error: unknown) => {
          const message =
            error instanceof YichayunLoginError
              ? error.message
              : `易查云自动登录失败：${error instanceof Error ? error.message : String(error)}`
          this.token = ''
          this.tokenExpiresAt = 0
          this.tokenSource = 'none'
          logger.warn('易查云自动登录失败', { user: maskAccount(user), message })
          throw new TradeAiAuthError(message)
        })
        .finally(() => {
          this.loginPromise = null
        })
    }
    return this.loginPromise
  }

  private acceptToken(token: string, source: CustomsAuthStatus['mode']): void {
    this.token = token
    this.tokenExpiresAt = tokenExpiryMs(token)
    this.tokenSource = source
  }

  async logout(): Promise<void> {
    this.authGeneration += 1
    this.token = ''
    this.tokenExpiresAt = 0
    this.tokenSource = 'none'
    this.loginResolve?.(false)
    this.loginResolve = null
    if (this.loginTimer) clearInterval(this.loginTimer)
    if (this.loginTimeout) clearTimeout(this.loginTimeout)
    this.loginTimer = null
    this.loginTimeout = null
    await session.fromPartition(PARTITION).clearStorageData()
    if (this.win && !this.win.isDestroyed()) this.win.close()
    this.win = null
  }

  async query(input: CustomsQueryInput): Promise<CustomsQueryResult> {
    const query = normalizeQuery(input)
    const warnings: string[] = []
    let rows: CustomsBuyerRow[] = []
    let total = 0
    let source: 'merchant' | 'trade' = 'merchant'

    try {
      const result = await this.fetchMerchants(query)
      rows = result.rows
      total = result.total
      if (!rows.length) {
        warnings.push('采购商聚合没有返回记录；可以换 HS 编码/国家/时间范围再试。')
      }
    } catch (error) {
      if (error instanceof TradeAiAuthError) throw error
      source = 'trade'
      warnings.push(
        `采购商聚合失败（${error instanceof Error ? error.message : String(error)}），改用贸易明细汇总。`,
      )
      const result = await this.fetchTradeBuyers(query)
      rows = result.rows
      total = result.total
    }

    return {
      total,
      rows: rows.slice(0, query.limit),
      warnings,
      query: input,
      source,
    }
  }

  dispose(): void {
    this.loginResolve?.(false)
    this.loginResolve = null
    if (this.loginTimer) clearInterval(this.loginTimer)
    if (this.loginTimeout) clearTimeout(this.loginTimeout)
    this.loginTimer = null
    this.loginTimeout = null
    if (this.win && !this.win.isDestroyed()) this.win.close()
    this.win = null
  }

  private openWindow(show: boolean): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) {
      if (show) {
        this.win.show()
        this.win.focus()
      }
      return this.win
    }
    this.win = new BrowserWindow({
      show,
      width: 1180,
      height: 840,
      minWidth: 980,
      minHeight: 680,
      title: '登录易查云',
      autoHideMenuBar: true,
      webPreferences: {
        partition: PARTITION,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    })
    this.win.webContents.setUserAgent(TRADEAI_UA)
    this.win.loadURL(HOME_URL).catch(() => undefined)
    this.win.webContents.setWindowOpenHandler(({ url }) => {
      return url.startsWith('https://') ? { action: 'allow' } : { action: 'deny' }
    })
    this.win.on('closed', () => {
      this.win = null
      this.loginResolve?.(false)
      this.loginResolve = null
    })
    return this.win
  }

  private async waitLoaded(): Promise<void> {
    const win = this.openWindow(false)
    if (!win.webContents.isLoading()) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 20000)
      win.webContents.once('did-finish-load', () => {
        clearTimeout(timer)
        resolve()
      })
      win.webContents.once('did-fail-load', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }

  private async readToken(): Promise<string> {
    await this.waitLoaded()
    if (!this.win || this.win.isDestroyed()) return ''
    try {
      const raw = await this.win.webContents.executeJavaScript(
        "window.localStorage.getItem('token') || window.sessionStorage.getItem('token')",
        true,
      )
      if (!raw) return ''
      const parsed = JSON.parse(String(raw)) as { accessToken?: string } | string
      if (typeof parsed === 'string') return parsed
      return String(parsed.accessToken || '')
    } catch {
      return ''
    }
  }

  private async checkLogin(finish: (value: boolean) => void): Promise<void> {
    try {
      const token = await this.readToken()
      if (token) {
        this.acceptToken(token, 'session')
        logger.info('易查云登录成功')
        finish(true)
        if (this.win && !this.win.isDestroyed()) this.win.close()
      }
    } catch {
      /* 登录页还没稳定 */
    }
  }

  private async ensureToken(): Promise<string> {
    if (this.tokenFresh()) return this.token
    this.token = ''
    this.tokenExpiresAt = 0
    this.tokenSource = 'none'

    const account = this.account()
    if (account.user && account.password && account.autoLogin) {
      return this.signInWithAccount()
    }

    try {
      const token = await this.readToken()
      if (token) {
        this.acceptToken(token, 'session')
        return token
      }
    } catch {
      /* fall through */
    }
    throw new TradeAiAuthError('请先在「海关数据」填写易查云账号，或者手动登录一次')
  }

  /** 企业详情：拿官网、公司邮箱、电话。bvdid 就是海关采购商记录里的 merchantId。 */
  async enterpriseInfo(bvdid: string): Promise<{
    website: string
    email: string
    name: string
    country: string
  }> {
    const id = String(bvdid || '').trim()
    if (!id) return { website: '', email: '', name: '', country: '' }
    const payload = await this.get(
      `/cliCredit/enterpriseInfo/abstractInfo?bvdid=${encodeURIComponent(id)}`,
    )
    const data = (payload.data ?? {}) as Record<string, unknown>
    const head = (data.headInfo ?? {}) as Record<string, unknown>
    const base = (data.baseInfo ?? {}) as Record<string, unknown>
    return {
      website: normalizeDomain(String(head.website ?? base.website ?? '')),
      email: String(base.email ?? head.email ?? ''),
      name: String(head.nameInternat ?? base.nameInternat ?? ''),
      country: String(head.countryName ?? base.countryName ?? ''),
    }
  }

  /** 易查云邮箱挖掘：返回该域名的公开联系人。调用会消耗邮箱挖掘额度。 */
  async mineEmails(domain: string): Promise<
    { name: string; position: string; email: string; phoneNumber: string }[]
  > {
    const target = normalizeDomain(domain)
    if (!target) return []
    const payload = await this.post('/cliEmail/emailScrape/listAccurateEmailInfo', {
      website: target,
    })
    const data = payload.data
    if (!Array.isArray(data)) return []
    return data
      .map((item) => item as Record<string, unknown>)
      .map((item) => ({
        name: String(item.name ?? '').trim(),
        position: String(item.position ?? '').trim(),
        email: String(item.email ?? '').trim().toLowerCase(),
        phoneNumber: String(item.phoneNumber ?? '').trim(),
      }))
      .filter((item) => item.email.includes('@'))
  }

  private requestHeaders(token: string): Record<string, string> {
    return {
      'content-type': 'application/json',
      'accept-language': 'zh-CN',
      authorization: token,
      origin: 'https://g3.trade-ai.com',
      referer: HOME_URL,
      'user-agent': TRADEAI_UA,
    }
  }

  /** 发一次请求；HTTP 401 / code 10003 视为需要重新登录，交给调用方决定是否换 token 重试。 */
  private async send(
    method: 'GET' | 'POST',
    path: string,
    body: Record<string, unknown> | undefined,
    token: string,
  ): Promise<{ payload: Record<string, unknown>; authFailed: boolean }> {
    const response = await fetch(`${this.apiBase}${path}`, {
      method,
      headers: this.requestHeaders(token),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(45000),
    })
    const text = await response.text()
    let payload: Record<string, unknown>
    try {
      payload = JSON.parse(text) as Record<string, unknown>
    } catch {
      throw new Error(`易查云返回了非 JSON 响应（HTTP ${response.status}）`)
    }
    const code = Number(payload.code)
    if (response.status === 401 || code === 10003) {
      return { payload, authFailed: true }
    }
    if (!response.ok) throw new Error(String(payload.message || `易查云 HTTP ${response.status}`))
    if (Number.isFinite(code) && code !== 200) {
      throw new Error(String(payload.message || `易查云返回错误码 ${code}`))
    }
    return { payload, authFailed: false }
  }

  /**
   * 带自动续期的请求：token 过期或被拒时，用保存的账号换一个新 token 再重试一次。
   * 没保存账号就只能提示手动登录。
   */
  private async requestJson(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const first = await this.send(method, path, body, await this.ensureToken())
    if (!first.authFailed) return first.payload

    this.token = ''
    this.tokenExpiresAt = 0
    this.tokenSource = 'none'
    const account = this.account()
    if (!account.user || !account.password || !account.autoLogin) {
      throw new TradeAiAuthError('易查云登录已过期，请重新登录（或在海关数据页开启自动登录）')
    }
    const token = await this.signInWithAccount()
    const retry = await this.send(method, path, body, token)
    if (retry.authFailed) {
      throw new TradeAiAuthError('易查云拒绝了新换的 token，请在海关数据页重新验证账号')
    }
    return retry.payload
  }

  private get(path: string): Promise<Record<string, unknown>> {
    return this.requestJson('GET', path)
  }

  private post(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.requestJson('POST', path, body)
  }

  private async fetchMerchants(
    query: CustomsQuery,
  ): Promise<{ rows: CustomsBuyerRow[]; total: number }> {
    const rows: CustomsBuyerRow[] = []
    let total = 0
    for (let page = 1; page <= MAX_PAGES && rows.length < query.limit; page += 1) {
      const payload = await this.post(
        '/cliExternal/tradeAnalysis/merchantAnalysisList',
        buildBuyerQuery(query, page, PAGE_SIZE),
      )
      const records = extractRecords(payload)
      total = extractTotal(payload, rows.length + records.length)
      rows.push(...normalizeBuyerRows(records))
      if (records.length < PAGE_SIZE || rows.length >= total) break
      await delay(300)
    }
    return { rows: dedupeBuyers(rows), total }
  }

  private async fetchTradeBuyers(
    query: CustomsQuery,
  ): Promise<{ rows: CustomsBuyerRow[]; total: number }> {
    const buyers = new Map<string, CustomsBuyerRow>()
    let total = 0
    for (let page = 1; page <= 5; page += 1) {
      const payload = await this.post(
        '/cliExternal/trade/search',
        buildBuyerQuery(query, page, 200),
      )
      const records = extractRecords(payload) as RawRecord[]
      total = extractTotal(payload, buyers.size)
      for (const record of records) {
        const name = String(
          (record as RawRecord & { consigneeName?: string }).consigneeName ??
            record.merchantName ??
            '',
        ).trim()
        if (!name) continue
        const country = recordCountry({
          ...record,
          countryName:
            (record as RawRecord & { destinationCountryName?: string }).destinationCountryName ??
            record.countryName,
        })
        const amount = Number(
          (record as RawRecord & { cargoValueUsd?: number }).cargoValueUsd ?? record.valueSum ?? 0,
        )
        const date = String(record.queryDate ?? record.lastDate ?? '').trim()
        const key = `${name.toLowerCase()}|${country.toLowerCase()}`
        const current = buyers.get(key) ?? {
          merchantId: '',
          name,
          country,
          count: 0,
          amountUsd: 0,
          lastDate: '',
        }
        current.count += 1
        current.amountUsd += Number.isFinite(amount) ? amount : 0
        if (date > current.lastDate) current.lastDate = date
        buyers.set(key, current)
      }
      if (records.length < 200 || buyers.size >= query.limit) break
      await delay(300)
    }
    return { rows: [...buyers.values()], total: total || buyers.size }
  }
}

function dedupeBuyers(rows: CustomsBuyerRow[]): CustomsBuyerRow[] {
  const map = new Map<string, CustomsBuyerRow>()
  for (const row of rows) {
    const key = `${row.name.toLowerCase()}|${row.country.toLowerCase()}`
    const current = map.get(key)
    if (!current) {
      map.set(key, row)
      continue
    }
    current.count += row.count
    current.amountUsd += row.amountUsd
    if (row.lastDate > current.lastDate) current.lastDate = row.lastDate
  }
  return [...map.values()]
}
