import { describe, expect, it } from 'vitest'
import { extractContactLinks, extractEmailsFromHtml } from '../electron/services/emailFinder'

describe('找邮箱：HTML 提取', () => {
  it('提取 mailto、实体编码邮箱，并过滤占位/退信/图片地址', () => {
    const html = `
      <a href="mailto:sales@acme-mining.com">Sales</a>
      <p>Procurement: buyer@acme-mining.com</p>
      <p>Duplicate: BUYER@acme-mining.com</p>
      <p>Obfuscated: info&#64;acme-mining.com</p>
      <p>No reply: no-reply@acme-mining.com</p>
      <p>Placeholder: user@example.com</p>
      <img src="logo@2x.png" />
    `
    const emails = extractEmailsFromHtml(html)
    expect(emails).toContain('sales@acme-mining.com')
    expect(emails).toContain('buyer@acme-mining.com')
    expect(emails).toContain('info@acme-mining.com')
    expect(emails).not.toContain('no-reply@acme-mining.com')
    expect(emails).not.toContain('user@example.com')
    expect(emails.filter((email) => email === 'buyer@acme-mining.com')).toHaveLength(1)
  })

  it('同一段 HTML 不会重复产出', () => {
    const html = 'a@acme.com a@acme.com A@ACME.COM'
    expect(extractEmailsFromHtml(html)).toEqual(['a@acme.com'])
  })
})

describe('找邮箱：联系页链接', () => {
  it('只保留同站联系/关于页，并补充常见路径', () => {
    const html = `
      <a href="/contact">Contact us</a>
      <a href="/about-us">About</a>
      <a href="https://other.com/contact">External</a>
      <a href="mailto:sales@acme.com">Email</a>
      <a href="/products">Products</a>
    `
    const links = extractContactLinks(html, 'https://acme.com/')
    expect(links).toContain('https://acme.com/contact')
    expect(links).toContain('https://acme.com/about-us')
    expect(links).not.toContain('https://other.com/contact')
    expect(links).not.toContain('https://acme.com/products')
    expect(links).toContain('https://acme.com/about')
  })
})
