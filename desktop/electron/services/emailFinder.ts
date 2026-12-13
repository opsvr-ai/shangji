import { lookup, resolveMx } from 'node:dns/promises'
import net from 'node:net'
import type { Database } from '../db'
import type { EmailCandidate, FindEmailsResult } from '../shared/types'
import { domainOf, normalizeDomain, normalizeEmail } from '../shared/util'

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36 LeadOps/0.2'
const EMAIL_RE = /[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi
const ROLE_RE =
  /^(info|sales|contact|office|export|procurement|purchas|buyer|sourcing|admin|hello|enquiry|inquiry|marketing)/i
const BLOCKED_LOCAL =
  /^(no-?reply|donotreply|postmaster|abuse|privacy|legal|unsubscribe|bounce|mailer-daemon|webmaster)$/i
const BLOCKED_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'domain.com',
  'yourdomain.com',
  'sentry.io',
  'sentry-next.wixpress.com',
  'wixpress.com',
  'schema.org',
  'w3.org',
])
const CONTACT_PATH_RE = /(contact|kontakt|contatti|contacto|about|company|team|impressum|联系|关于|团队)/i
const COMMON_PATHS = ['/contact', '/contact-us', '/about', '/about-us', '/company', '/impressum', '/kontakt']
const MAX_PAGES = 6
const TIMEOUT_MS = 6000
const TOTAL_TIMEOUT_MS = 22000
const MAX_BYTES = 1_400_000

interface Bucket {
  urls: Set<string>
  snippet: string
  mailto: boolean
  contactPage: boolean
  search: boolean
}

interface FetchResult {
  url: string
  html: string
}

function isPrivateAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    const parts = address.split('.').map(Number)
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true
    if (parts[0] === 169 && parts[1] === 254) return true
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 168) return true
    return false
  }
  if (net.isIPv6(address)) {
    const value = address.toLowerCase()
    return (
      value === '::1' ||
      value === '::' ||
      value.startsWith('fc') ||
      value.startsWith('fd') ||
      value.startsWith('fe80:')
    )
  }
  return true
}

async function assertSafeUrl(raw: string): Promise<URL> {
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('只支持 http/https')
  if (!url.hostname || url.hostname === 'localhost' || url.hostname.endsWith('.local')) {
    throw new Error('不允许访问本机地址')
  }
  const addresses = await lookup(url.hostname, { all: true })
  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new Error('不允许访问内网地址')
  }
  return url
}

async function fetchText(raw: string, redirects = 0): Promise<FetchResult> {
  const safe = await assertSafeUrl(raw)
  if (redirects > 3) throw new Error('重定向次数过多')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(safe.toString(), {
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        'accept-language': 'en-US,en;q=0.9',
      },
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) throw new Error(`HTTP ${response.status}`)
      return fetchText(new URL(location, safe).toString(), redirects + 1)
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const contentType = (response.headers.get('content-type') || '').toLowerCase()
    if (contentType && !contentType.includes('text/html') && !contentType.includes('text/plain')) {
      throw new Error('不是网页')
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    return { url: safe.toString(), html: buffer.subarray(0, MAX_BYTES).toString('utf8') }
  } finally {
    clearTimeout(timer)
  }
}

export function isUsableEmail(raw: string): boolean {
  const email = normalizeEmail(raw)
  if (!email || email.length > 254 || !email.includes('@')) return false
  const [local, domain] = email.split('@')
  if (!local || !domain || local.length > 64) return false
  if (BLOCKED_LOCAL.test(local) || BLOCKED_DOMAINS.has(domain)) return false
  if (/\.(png|jpe?g|gif|webp|svg|css|js|woff2?|ttf|ico)$/i.test(domain)) return false
  if (/^\d+\.\d+\.\d+\.\d+$/.test(domain)) return false
  return true
}

/** 纯函数：从一段 HTML 里提取邮箱，供单测和搜索页复用。 */
export function extractEmailsFromHtml(html: string): string[] {
  const decoded = String(html || '')
    .replace(/&#64;/gi, '@')
    .replace(/&#x40;/gi, '@')
    .replace(/&commat;/gi, '@')
    .replace(/%40/gi, '@')
    .replace(/\s*[[(]at[\])]\s*/gi, '@')
  const found = new Set<string>()
  for (const match of decoded.matchAll(EMAIL_RE)) {
    const email = normalizeEmail(match[0])
    if (isUsableEmail(email)) found.add(email)
  }
  return [...found]
}

function contextOf(html: string, email: string): string {
  const index = html.toLowerCase().indexOf(email.toLowerCase())
  if (index < 0) return ''
  return html
    .slice(Math.max(0, index - 180), index + email.length + 180)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

/** 纯函数：找同站的联系/关于页，供单测。 */
export function extractContactLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl)
  const links = new Set<string>()
  const add = (raw: string): void => {
    try {
      const url = new URL(raw, base)
      if (!/^https?:$/.test(url.protocol)) return
      if (url.hostname !== base.hostname) return
      links.add(`${url.origin}${url.pathname}`)
    } catch {
      /* ignore */
    }
  }
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].trim()
    if (/^(mailto:|tel:|javascript:|#)/i.test(href)) continue
    const text = match[2].replace(/<[^>]+>/g, ' ').toLowerCase()
    if (CONTACT_PATH_RE.test(`${href} ${text}`)) add(href)
  }
  for (const path of COMMON_PATHS) add(path)
  return [...links].slice(0, 10)
}

function collectPage(html: string, url: string, buckets: Map<string, Bucket>): void {
  const lower = html.toLowerCase()
  for (const email of extractEmailsFromHtml(html)) {
    const current = buckets.get(email) ?? {
      urls: new Set<string>(),
      snippet: '',
      mailto: false,
      contactPage: false,
      search: false,
    }
    current.urls.add(url)
    if (!current.snippet) current.snippet = contextOf(html, email)
    if (lower.includes(`mailto:${email}`)) current.mailto = true
    try {
      if (CONTACT_PATH_RE.test(new URL(url).pathname)) current.contactPage = true
    } catch {
      /* ignore */
    }
    buckets.set(email, current)
  }
}

export async function checkMx(
  domain: string,
  cache: Map<string, { ok: boolean; host: string }> = new Map(),
): Promise<{ ok: boolean; host: string }> {
  const cached = cache.get(domain)
  if (cached) return cached
  let result: { ok: boolean; host: string } = { ok: false, host: '' }
  try {
    const records = await resolveMx(domain)
    if (records.length) {
      const first = [...records].sort((a, b) => a.priority - b.priority)[0]
      result = { ok: true, host: first.exchange.replace(/\.$/, '') }
    }
  } catch {
    /* fall through to A record */
  }
  if (!result.ok) {
    try {
      await lookup(domain)
      result = { ok: true, host: 'A 记录' }
    } catch {
      result = { ok: false, host: '' }
    }
  }
  cache.set(domain, result)
  return result
}

async function searchPublic(domain: string): Promise<{ emails: string[]; warning?: string }> {
  try {
    const page = await fetchText(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`"@${domain}"`)}`,
    )
    return { emails: extractEmailsFromHtml(page.html) }
  } catch (error) {
    return {
      emails: [],
      warning: `公开搜索失败：${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

/**
 * 独立找邮箱：只读公司官网与公开搜索结果，不依赖任何浏览器扩展或外部脚本。
 * 结果不自动入库；由用户在界面里勾选后再成为联系人。
 */
export async function findCompanyEmails(
  db: Database,
  companyId: number,
  options: { useSearch?: boolean } = {},
): Promise<FindEmailsResult> {
  const company = db
    .prepare('SELECT id, name, domain FROM companies WHERE id = ?')
    .get<{ id: number; name: string; domain: string }>(Number(companyId))
  if (!company) throw new Error('商机不存在')

  const domain = normalizeDomain(company.domain)
  if (!domain) {
    return {
      companyId: company.id,
      domain: '',
      pagesScanned: 0,
      candidates: [],
      warnings: ['这家公司还没有域名，先在商机编辑里补域名，再找邮箱。'],
    }
  }

  const buckets = new Map<string, Bucket>()
  const warnings: string[] = []
  const deadline = Date.now() + TOTAL_TIMEOUT_MS
  let pagesScanned = 0
  let home: FetchResult | null = null
  for (const scheme of ['https', 'http']) {
    if (Date.now() > deadline) break
    try {
      home = await fetchText(`${scheme}://${domain}/`)
      pagesScanned += 1
      collectPage(home.html, home.url, buckets)
      break
    } catch (error) {
      warnings.push(`${scheme}://${domain} 打不开：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  if (home) {
    const links = extractContactLinks(home.html, home.url)
    for (const link of links) {
      if (pagesScanned >= MAX_PAGES) break
      if (Date.now() > deadline) {
        warnings.push('抓取超过 22 秒，已先返回已找到的结果')
        break
      }
      if (link === home.url) continue
      try {
        const page = await fetchText(link)
        pagesScanned += 1
        collectPage(page.html, page.url, buckets)
      } catch {
        /* 单页失败不影响整体 */
      }
    }
  }

  if (options.useSearch && Date.now() < deadline) {
    const search = await searchPublic(domain)
    if (search.warning) warnings.push(search.warning)
    for (const email of search.emails) {
      const current = buckets.get(email) ?? {
        urls: new Set<string>(),
        snippet: '',
        mailto: false,
        contactPage: false,
        search: false,
      }
      current.search = true
      current.urls.add('DuckDuckGo')
      buckets.set(email, current)
    }
  }

  const existing = new Set(
    db.prepare('SELECT email FROM contacts').all<{ email: string }>().map((row) => row.email),
  )
  const mxCache = new Map<string, { ok: boolean; host: string }>()
  const candidates: EmailCandidate[] = []
  for (const [email, bucket] of buckets) {
    const emailDomain = domainOf(email)
    const mx = await checkMx(emailDomain, mxCache)
    const sameDomain = emailDomain === domain
    const role = ROLE_RE.test(email.split('@')[0] || '')
    let score = sameDomain ? 50 : -20
    const reasons: string[] = [sameDomain ? '公司域名' : '第三方域名']
    if (bucket.contactPage) {
      score += 15
      reasons.push('联系页')
    }
    if (bucket.mailto) {
      score += 10
      reasons.push('mailto')
    }
    if (role) {
      score += 10
      reasons.push('角色邮箱')
    }
    if (mx.ok) {
      score += 15
      reasons.push('MX 正常')
    }
    if (bucket.search) {
      score += 5
      reasons.push('公开搜索')
    }
    if (!mx.ok) reasons.push('MX 未解析')
    if (bucket.mailto || score > 0) {
      candidates.push({
        email,
        domain: emailDomain,
        mxOk: mx.ok,
        mxHost: mx.host,
        score,
        reasons,
        sourceUrl: [...bucket.urls][0] || '',
        snippet: bucket.snippet,
        alreadyExists: existing.has(email),
        suggestedPriority: sameDomain ? 2 : 4,
      })
    }
  }

  candidates.sort((a, b) => Number(b.mxOk) - Number(a.mxOk) || b.score - a.score || a.email.localeCompare(b.email))
  if (!candidates.length) warnings.push('没有找到可用邮箱；可能官网未公开，需要人工补充。')
  return {
    companyId: company.id,
    domain,
    pagesScanned,
    candidates: candidates.slice(0, 30),
    warnings: [...new Set(warnings)],
  }
}
