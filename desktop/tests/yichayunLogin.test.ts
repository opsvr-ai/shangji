import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  encryptLoginPassword,
  loginWithPassword,
  tokenExpiryMs,
  YichayunLoginError,
} from '../electron/services/yichayunLogin'

let server: Server | null = null

afterEach(async () => {
  if (server) {
    await new Promise<void>((resolve) => server!.close(() => resolve()))
    server = null
  }
})

function listen(handler: Parameters<typeof createServer>[0]): Promise<string> {
  return new Promise((resolve) => {
    server = createServer(handler)
    server.listen(0, '127.0.0.1', () => {
      const port = (server!.address() as AddressInfo).port
      resolve(`http://127.0.0.1:${port}`)
    })
  })
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => resolve(body))
  })
}

function makeJwt(expSeconds: number): string {
  const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp: expSeconds })}.signature`
}

describe('易查云账号密码登录', () => {
  it('按站点公钥做 1024 位 RSA PKCS#1 v1.5 加密，每次填充都不同', () => {
    const cipher = encryptLoginPassword('secret-pass')
    const raw = Buffer.from(cipher, 'base64')
    expect(raw.length).toBe(128)
    expect(raw.includes(Buffer.from('secret-pass'))).toBe(false)
    expect(encryptLoginPassword('secret-pass')).not.toBe(cipher)
  })

  it('超过 117 字节的密码给出可读错误', () => {
    expect(() => encryptLoginPassword('x'.repeat(118))).toThrow(YichayunLoginError)
    expect(() => encryptLoginPassword('')).toThrow(/密码为空/)
  })

  it('从 JWT 里解析过期时间', () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    expect(tokenExpiryMs(makeJwt(exp))).toBe(exp * 1000)
    expect(tokenExpiryMs('not-a-jwt')).toBe(0)
    expect(tokenExpiryMs('')).toBe(0)
  })

  it('登录接口返回 token 时直接取出', async () => {
    const jwt = makeJwt(Math.floor(Date.now() / 1000) + 3600)
    let captured: Record<string, unknown> = {}
    let headers: IncomingMessage['headers'] = {}
    const base = await listen(async (request, response) => {
      headers = request.headers
      captured = JSON.parse(await readBody(request)) as Record<string, unknown>
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ code: 200, token: jwt }))
    })

    const result = await loginWithPassword('gltg001', 'secret-pass', { apiBase: base })

    expect(result.token).toBe(jwt)
    expect(result.expiresAt).toBe(tokenExpiryMs(jwt))
    expect(captured).toMatchObject({ userName: 'gltg001' })
    expect(Buffer.from(String(captured.password), 'base64').length).toBe(128)
    expect(String(captured.password)).not.toContain('secret-pass')
    expect(headers.origin).toBe('https://g3.trade-ai.com')
    expect(String(headers['content-type'])).toContain('application/json')
  })

  it('兼容 token 放在 data.accessToken 里的返回结构', async () => {
    const jwt = makeJwt(Math.floor(Date.now() / 1000) + 60)
    const base = await listen(async (request, response) => {
      await readBody(request)
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ code: 200, data: { accessToken: jwt } }))
    })
    const result = await loginWithPassword('gltg002', 'pw', { apiBase: base })
    expect(result.token).toBe(jwt)
  })

  it('账号或密码错误时给出可读错误', async () => {
    const base = await listen(async (request, response) => {
      await readBody(request)
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ code: 10002, message: 'username or password error' }))
    })
    await expect(loginWithPassword('gltg001', 'wrong', { apiBase: base })).rejects.toThrow(
      /账号或密码不正确/,
    )
  })

  it('接口返回非 JSON 时不假装成功', async () => {
    const base = await listen(async (request, response) => {
      await readBody(request)
      response.writeHead(502, { 'content-type': 'text/html' })
      response.end('<html>bad gateway</html>')
    })
    await expect(loginWithPassword('gltg001', 'pw', { apiBase: base })).rejects.toThrow(/非 JSON/)
  })
})
