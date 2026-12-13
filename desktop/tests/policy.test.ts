import { describe, expect, it } from 'vitest'
import { evaluatePolicy, missingSenderFields, type PolicyContext, type PolicyInput } from '../electron/services/policy'

function input(overrides: Partial<PolicyInput> = {}): PolicyInput {
  return {
    subject: 'Xanthate supply — SIBX 90% pellet for Test Mining Co',
    body: 'Dear Dennis,\n\nWe manufacture xanthate collectors in Tianjin.\n\nBest regards,\nLi Wei',
    toEmail: 'dennis@testmining.com',
    companyName: 'Test Mining Co',
    firstName: 'Dennis',
    contact: { valid: true, matchType: 'exact' },
    companyDomain: 'testmining.com',
    ...overrides,
  }
}

function context(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    sender: {
      name: 'Li Wei',
      title: 'Export Manager',
      company: 'Tianjin Greentag Technology Co., Ltd.',
      address: 'No. 18 Haitai West Road, Tianjin',
      phone: '+86 22 8371 6620',
      email: 'li.wei@greentagchem.com',
    },
    dailyLimit: 30,
    domainLimit: 30,
    todaySent: 3,
    domainSentToday: 1,
    optoutEmails: new Set<string>(),
    alreadySentEmail: false,
    alreadySentCompany: false,
    window: { windowStart: '00:00', windowEnd: '23:59', weekdaysOnly: false },
    now: new Date('2026-12-07T10:00:00+08:00'),
    ...overrides,
  }
}

const codes = (result: { blockers: { code: string }[] }) => result.blockers.map((item) => item.code)

describe('发送红线', () => {
  it('干净的一封：没有拦截项', () => {
    const result = evaluatePolicy(input(), context())
    expect(result.blockers).toHaveLength(0)
  })

  it('TODO_ 未填 → 拦截', () => {
    const result = evaluatePolicy(input({ body: 'Dear Dennis,\n\nTODO_+86 phone' }), context())
    expect(codes(result)).toContain('TODO_PLACEHOLDER')
  })

  it('退订邮箱 → 拦截，永久不发', () => {
    const result = evaluatePolicy(input(), context({ optoutEmails: new Set(['dennis@testmining.com']) }))
    expect(codes(result)).toContain('OPT_OUT')
  })

  it('联系人地址失效 → 拦截', () => {
    const result = evaluatePolicy(input({ contact: { valid: false, matchType: 'exact' } }), context())
    expect(codes(result)).toContain('OPT_OUT')
  })

  it('异域名 → 拦截', () => {
    const result = evaluatePolicy(input({ toEmail: 'dennis@gmail.com' }), context())
    expect(codes(result)).toContain('CROSS_DOMAIN')
  })

  it('match 不是 exact → 拦截（无法证明同域）', () => {
    const result = evaluatePolicy(input({ contact: { valid: true, matchType: 'other' } }), context())
    expect(codes(result)).toContain('CROSS_DOMAIN')
  })

  it('公司没有域名 → 拦截', () => {
    const result = evaluatePolicy(input({ companyDomain: '' }), context())
    expect(codes(result)).toContain('CROSS_DOMAIN')
  })

  it('超过单日上限 → 拦截', () => {
    const result = evaluatePolicy(input(), context({ todaySent: 30 }))
    expect(codes(result)).toContain('DAILY_LIMIT')
  })

  it('超过单域上限 → 拦截', () => {
    const result = evaluatePolicy(input(), context({ domainSentToday: 30 }))
    expect(codes(result)).toContain('DOMAIN_LIMIT')
  })

  it('模板变量未解析 → 拦截', () => {
    const result = evaluatePolicy(input({ body: 'Dear {first},\n\n{spec_line}' }), context())
    expect(codes(result)).toContain('TEMPLATE_VARS')
  })

  it('公司名为空 → 拦截', () => {
    const result = evaluatePolicy(input({ companyName: '' }), context())
    expect(codes(result)).toContain('TEMPLATE_VARS')
  })

  it('联系人没有姓名不算缺变量（模板会退回 Purchasing Team）', () => {
    const result = evaluatePolicy(input({ firstName: '' }), context())
    expect(codes(result)).not.toContain('TEMPLATE_VARS')
  })

  it('发件人信息缺失 → 拦截', () => {
    const result = evaluatePolicy(
      input(),
      context({ sender: { ...context().sender, address: 'TODO_公司地址' } }),
    )
    expect(codes(result)).toContain('SENDER_INCOMPLETE')
    expect(codes(result)).not.toContain('TODO_PLACEHOLDER')
  })

  it('同邮箱/同公司发过 → 拦截', () => {
    expect(codes(evaluatePolicy(input(), context({ alreadySentEmail: true })))).toContain('DUPLICATE_SEND')
    expect(codes(evaluatePolicy(input(), context({ alreadySentCompany: true })))).toContain('DUPLICATE_SEND')
  })

  it('非发送时段只给警告，不拦截', () => {
    const result = evaluatePolicy(
      input(),
      context({ window: { windowStart: '09:00', windowEnd: '17:30', weekdaysOnly: true }, now: new Date('2026-12-07T20:00:00+08:00') }),
    )
    expect(result.blockers).toHaveLength(0)
    expect(result.warnings.map((item) => item.code)).toContain('OUTSIDE_WINDOW')
  })

  it('额度只剩 3 封给警告', () => {
    const result = evaluatePolicy(input(), context({ todaySent: 27 }))
    expect(result.warnings.map((item) => item.code)).toContain('QUOTA_LOW')
  })

  it('多条红线同时命中时全部列出', () => {
    const result = evaluatePolicy(
      input({ toEmail: 'x@gmail.com', body: 'TODO_...' }),
      context({ todaySent: 30, alreadySentCompany: true }),
    )
    expect(codes(result)).toEqual(
      expect.arrayContaining(['TODO_PLACEHOLDER', 'CROSS_DOMAIN', 'DAILY_LIMIT', 'DUPLICATE_SEND']),
    )
  })
})

describe('发件人完整性', () => {
  it('缺字段会被列出来', () => {
    expect(
      missingSenderFields({
        name: '',
        title: 'Export Manager',
        company: 'Greentag',
        address: 'Tianjin',
        phone: '+86',
        email: 'bad-email',
      }),
    ).toEqual(['发件人姓名', '发件邮箱格式'])
  })
})
