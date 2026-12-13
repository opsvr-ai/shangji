import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { TradeAiService, TradeAiAuthError } from '../electron/services/tradeai'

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

const account = { user: 'gltg001', password: 'secret-pass', autoLogin: true }

const buyerPayload = {
  code: 200,
  data: {
    total: 1,
    records: [
      {
        merchantId: 'M1',
        merchantName: 'Buyer One',
        countryName: '秘鲁',
        count: 1,
        valueSum: 100,
        latestDate: '2026-01-01',
      },
    ],
  },
}

describe('易查云账号自动登录', () => {
  it('status 用保存的账号静默登录，查询复用同一 token', async () => {
    const jwt = makeJwt(Math.floor(Date.now() / 1000) + 3600)
    let logins = 0
    const authHeaders: string[] = []
    const base = await listen(async (request, response) => {
      if (request.url === '/cliBms/auth/login') {
        const body = JSON.parse(await readBody(request)) as Record<string, unknown>
        logins += 1
        expect(body.userName).toBe('gltg001')
        expect(Buffer.from(String(body.password), 'base64').length).toBe(128)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ code: 200, token: jwt }))
        return
      }
      await readBody(request)
      authHeaders.push(String(request.headers.authorization || ''))
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(buyerPayload))
    })

    const service = new TradeAiService({ apiBase: base, account: () => account })
    const status = await service.status()
    expect(status).toMatchObject({
      loggedIn: true,
      mode: 'account',
      user: 'gltg001',
      accountConfigured: true,
      autoLogin: true,
    })
    expect(status.expiresAt).toBeTruthy()

    const result = await service.query({
      hsCode: '29309020',
      dateFrom: '2025-01-01',
      dateTo: '2025-12-31',
      limit: 10,
    })
    expect(result.rows).toHaveLength(1)
    expect(logins).toBe(1)
    expect(authHeaders[0]).toBe(jwt)
  })

  it('token 被拒（401）时用保存的账号换新 token 并重试一次', async () => {
    const jwt = makeJwt(Math.floor(Date.now() / 1000) + 3600)
    let logins = 0
    let buyerCalls = 0
    const base = await listen(async (request, response) => {
      if (request.url === '/cliBms/auth/login') {
        await readBody(request)
        logins += 1
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ code: 200, token: jwt }))
        return
      }
      await readBody(request)
      buyerCalls += 1
      if (request.headers.authorization === 'stale-token') {
        response.writeHead(401, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ code: 10003, message: 'Token Validation Failed' }))
        return
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(buyerPayload))
    })

    const service = new TradeAiService({
      apiBase: base,
      token: 'stale-token',
      account: () => account,
    })
    const result = await service.query({
      hsCode: '29309020',
      dateFrom: '2025-01-01',
      dateTo: '2025-12-31',
      limit: 10,
    })
    expect(result.rows).toHaveLength(1)
    expect(logins).toBe(1)
    expect(buyerCalls).toBe(2)
  })

  it('账号密码错误时 status 返回原因，查询抛出鉴权错误', async () => {
    const base = await listen(async (request, response) => {
      if (request.url === '/cliBms/auth/login') {
        await readBody(request)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ code: 10002, message: 'username or password error' }))
        return
      }
      await readBody(request)
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(buyerPayload))
    })

    const service = new TradeAiService({ apiBase: base, account: () => account })
    const status = await service.status()
    expect(status.loggedIn).toBe(false)
    expect(status.error).toMatch(/账号或密码不正确/)

    await expect(
      service.query({
        hsCode: '29309020',
        dateFrom: '2025-01-01',
        dateTo: '2025-12-31',
        limit: 10,
      }),
    ).rejects.toBeInstanceOf(TradeAiAuthError)
  })

  it('关掉自动登录后不再用保存的账号登录', async () => {
    let logins = 0
    const base = await listen(async (request, response) => {
      if (request.url === '/cliBms/auth/login') {
        await readBody(request)
        logins += 1
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ code: 200, token: makeJwt(Date.now() / 1000 + 3600) }))
        return
      }
      await readBody(request)
      response.writeHead(401, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ code: 10003, message: 'Token Validation Failed' }))
    })

    // 没有可读的登录窗口（单测环境），status 应该老老实实报未登录
    const service = new TradeAiService({
      apiBase: base,
      account: () => ({ ...account, autoLogin: false }),
    })
    const status = await service.status()
    expect(status.loggedIn).toBe(false)
    expect(status.autoLogin).toBe(false)
    expect(logins).toBe(0)
  })
})
