import { CN_DOMAINS, TEMPLATE_VARS, type Segment, type TemplateVar } from '../shared/constants'

export interface RenderCompany {
  name: string
  country: string
  nature: string
  domain: string
  productDesc: string
}

export interface RenderContact {
  name: string
  title: string
}

export interface RenderSender {
  name: string
  title: string
  company: string
  address: string
  phone: string
  email: string
}

const VAR_RE = /\{([a-z][a-z0-9_]*)\}/g

export function segmentOf(nature: string, domain: string): Segment {
  if (CN_DOMAINS.has(String(domain || '').trim().toLowerCase())) return 'cn'
  const n = String(nature || '').toLowerCase()
  if (['矿山', 'mine', 'mining', '矿业'].some((k) => n.includes(k))) return 'mining'
  return 'dealer'
}

/** 取不到人名时退回 Purchasing Team / 采购部——「Dear there」比群发更像垃圾邮件。 */
export function firstName(name: string, segment: Segment = 'mining'): string {
  const fallback = segment === 'cn' ? '采购部' : 'Purchasing Team'
  const n = String(name || '')
    .trim()
    .replace(/^[-–—\s]+|[-–—\s]+$/g, '')
  if (!n || n.length <= 2) return fallback
  const parts = n.replace(/,/g, ' ').split(/\s+/).filter(Boolean)
  if (!parts.length) return fallback
  const cand = parts[0]
  if (cand.length <= 1 || (cand === cand.toUpperCase() && cand.length > 4)) {
    return parts[parts.length - 1]
  }
  return cand
}

/** 只提规格代号，不提「我们从数据里看到」——那会让对方立刻警惕。 */
export function specLine(productDesc: string, segment: Segment): string {
  const d = String(productDesc || '').toUpperCase()
  const codes = ['SIBX', 'PAX', 'SIPX', 'SBX'].filter((k) => d.includes(k))
  if (!codes.length && !d.includes('PELLET')) return ''
  const spec = codes.length ? codes.join(' / ') : 'pelletised xanthate'
  if (segment === 'mining') {
    return (
      `We understand ${spec} collectors are typically used in flotation ` +
      `circuits like yours; these are the grades we produce in volume.\n`
    )
  }
  const verb = spec.includes(' / ') ? 'are' : 'is'
  return (
    `${spec} ${verb} among the grades we ship most often to distributors, ` +
    `so lead times and lot sizes are predictable.\n`
  )
}

export function buildVars(
  company: RenderCompany,
  contact: RenderContact,
  sender: RenderSender,
  segment: Segment,
): Record<TemplateVar, string> {
  return {
    first: firstName(contact.name, segment),
    company: company.name || '',
    country: company.country || '',
    spec_line: specLine(company.productDesc, segment),
    sender_name: sender.name || '',
    sender_title: sender.title || '',
    sender_company: sender.company || '',
    sender_address: sender.address || '',
    sender_phone: sender.phone || '',
    sender_email: sender.email || '',
  }
}

export function renderTemplate(template: string, vars: Partial<Record<TemplateVar, string>>): string {
  return String(template || '').replace(VAR_RE, (match, key: string) => {
    if (key in vars) return vars[key as TemplateVar] ?? ''
    return match
  })
}

export function extractVars(template: string): string[] {
  const found: string[] = []
  for (const match of String(template || '').matchAll(VAR_RE)) {
    if (!found.includes(match[1])) found.push(match[1])
  }
  return found
}

/** 模板里出现的未知变量（拼错、或用了不支持的变量） */
export function unknownVars(template: string): string[] {
  const known = new Set<string>(TEMPLATE_VARS)
  return extractVars(template).filter((v) => !known.has(v))
}

/** 渲染后仍然残留的占位符 = 有变量没被替换 */
export function unresolvedVars(text: string): string[] {
  return extractVars(text)
}

export function hasTodo(text: string): boolean {
  return /TODO_/i.test(String(text || ''))
}
