import { describe, expect, it } from 'vitest'
import {
  buildVars,
  firstName,
  renderTemplate,
  segmentOf,
  specLine,
  unknownVars,
  unresolvedVars,
} from '../electron/services/render'
import { classifyMessage } from '../electron/services/classify'
import { parseCsvTable, toCsv } from '../electron/services/csv'

describe('模板渲染', () => {
  it('称呼：取第一个词，取不到时退回团队称呼', () => {
    expect(firstName('Dennis Alejandro Llangari')).toBe('Dennis')
    expect(firstName('')).toBe('Purchasing Team')
    expect(firstName('Li')).toBe('Purchasing Team')
    expect(firstName('王伟', 'cn')).toBe('采购部')
    expect(firstName('张伟明', 'cn')).toBe('张伟明')
  })

  it('规格行：矿山说行业通用，经销商说出货最多', () => {
    expect(specLine('SIBX 90% PELLET', 'mining')).toContain('flotation')
    expect(specLine('SIBX 90% PELLET', 'dealer')).toContain('ship most often')
    expect(specLine('', 'mining')).toBe('')
  })

  it('分段：中资总部走中文，其余按矿山/经销商', () => {
    expect(segmentOf('矿山', 'zijinmining.com')).toBe('cn')
    expect(segmentOf('矿山', 'corriente.com.ec')).toBe('mining')
    expect(segmentOf('经销商', 'quadrachemicals.com')).toBe('dealer')
  })

  it('渲染只替换已知变量，未知变量保留', () => {
    const text = renderTemplate('Dear {first}, buy {unknown_thing}', { first: 'Dennis' })
    expect(text).toBe('Dear Dennis, buy {unknown_thing}')
    expect(unknownVars('a {first} b {typo}')).toEqual(['typo'])
    expect(unresolvedVars('a {first} b {company}')).toEqual(['first', 'company'])
  })

  it('buildVars 拼出发件人与公司字段', () => {
    const vars = buildVars(
      { name: 'Ecuacorriente S.A.', country: '厄瓜多尔', nature: '矿山', domain: 'corriente.com.ec', productDesc: 'SIBX 90% PELLET' },
      { name: 'Dennis Llangari', title: 'Procurement' },
      {
        name: 'Li Wei',
        title: 'Export Manager',
        company: 'Greentag',
        address: 'Tianjin',
        phone: '+86',
        email: 'li.wei@greentagchem.com',
      },
      'mining',
    )
    expect(vars.first).toBe('Dennis')
    expect(vars.company).toBe('Ecuacorriente S.A.')
    expect(vars.spec_line).toContain('SIBX')
    expect(vars.sender_company).toBe('Greentag')
  })
})

describe('收信分类（与 collect_replies.py 对齐）', () => {
  it('退信', () => {
    expect(classifyMessage('mailer-daemon@exmail.qq.com', 'Undelivered Mail', '')).toBe('bounce')
    expect(classifyMessage('a@b.com', 'Delivery Status Notification (Failure)', '')).toBe('bounce')
  })
  it('退订', () => {
    expect(classifyMessage('buyer@x.com', 'Re: hello', 'Please unsubscribe me')).toBe('unsubscribe')
    expect(classifyMessage('buyer@x.com', '退订', '')).toBe('unsubscribe')
  })
  it('自动回复', () => {
    expect(classifyMessage('buyer@x.com', 'Automatic reply: hello', 'I am on annual leave')).toBe('auto')
  })
  it('普通回复', () => {
    expect(classifyMessage('buyer@x.com', 'Re: quotation', 'Please send price list')).toBe('reply')
  })
})

describe('CSV 解析', () => {
  it('处理引号内逗号、换行和转义引号', () => {
    const text = '\uFEFFid,body\r\nD001,"Dear Dennis,\r\n\r\nHe said ""hello"", ok"\r\n'
    const table = parseCsvTable(text)
    expect(table.headers).toEqual(['id', 'body'])
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0].body).toContain('He said "hello", ok')
    expect(table.rows[0].body).toContain('\n')
  })

  it('导出带 BOM，Excel 打开不乱码', () => {
    const csv = toCsv(['a', 'b'], [['1', 'x,y']])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('"x,y"')
  })
})
