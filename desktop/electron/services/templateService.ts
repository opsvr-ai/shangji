import type { TemplateValidation } from '../shared/types'
import { buildVars, hasTodo, renderTemplate, unknownVars, unresolvedVars } from './render'
import { missingSenderFields } from './policy'
import type { SettingsService } from './settings'

export const SAMPLE_COMPANY = {
  name: 'Ecuacorriente S.A.',
  country: '厄瓜多尔',
  nature: '矿山',
  domain: 'corriente.com.ec',
  productDesc: 'SIBX 90% PELLET',
}

export const SAMPLE_CONTACT = {
  name: 'Dennis Llangari',
  title: 'Procurement and Logistics Manager',
}

export interface TemplateDraft {
  segment: 'mining' | 'dealer' | 'cn'
  subject: string
  body: string
}

export function previewTemplate(
  template: TemplateDraft,
  settings: SettingsService,
): { subject: string; body: string } {
  const vars = buildVars(SAMPLE_COMPANY, SAMPLE_CONTACT, settings.sender(), template.segment)
  return {
    subject: renderTemplate(template.subject, vars),
    body: renderTemplate(template.body, vars),
  }
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values))
}

export function validateTemplate(template: TemplateDraft, settings: SettingsService): TemplateValidation {
  const errors: string[] = []
  const warnings: string[] = []
  const preview = previewTemplate(template, settings)
  const unknown = unique([...unknownVars(template.subject), ...unknownVars(template.body)])
  const unresolved = unique([
    ...unresolvedVars(preview.subject),
    ...unresolvedVars(preview.body),
  ]).filter((v) => !unknown.includes(v))

  if (unknown.length) errors.push(`未知变量：${unknown.map((v) => `{${v}}`).join('、')}`)
  if (unresolved.length) errors.push(`变量未被替换：${unresolved.map((v) => `{${v}}`).join('、')}`)
  if (!template.subject.trim()) errors.push('主题不能为空')
  if (!template.body.trim()) errors.push('正文不能为空')
  if (hasTodo(template.subject) || hasTodo(template.body)) errors.push('模板里还有 TODO_ 占位符')

  const missing = missingSenderFields(settings.sender())
  if (missing.length) warnings.push(`发件人信息还缺：${missing.join('、')}（预览签名会是空的）`)

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    unresolved,
    previewSubject: preview.subject,
    previewBody: preview.body,
  }
}
