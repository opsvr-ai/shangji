import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { TradeAiService } from '../electron/services/tradeai'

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

function readBody(request: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => resolve(body))
  })
}

describe('易查云 HTTP 客户端', () => {
  it('调用采购商聚合接口并解析记录', async () => {
    let captured: Record<string, unknown> | null = null
    const base = await listen(async (request, response) => {
      captured = JSON.parse(await readBody(request)) as Record<string, unknown>
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify({
          code: 200,
          data: {
            total: 2,
            records: [
              { merchantId: 'M1', merchantName: 'Buyer One', countryName: '秘鲁', count: 3, valueSum: 1000, latestDate: '2026-01-01' },
              { merchantId: 'M2', merchantName: 'Buyer Two', countryName: '智利', count: 2, valueSum: 800, latestDate: '2026-02-01' },
            ],
          },
        }),
      )
    })
    const service = new TradeAiService({ token: 'token-1', apiBase: base })
    const result = await service.query({
      hsCode: '29309020',
      countryCode: 'PE',
      dateFrom: '2025-01-01',
      dateTo: '2025-12-31',
      limit: 300,
    })
    expect(result.source).toBe('merchant')
    expect(result.rows).toHaveLength(2)
    expect(result.rows[0]).toMatchObject({ name: 'Buyer One', country: '秘鲁', count: 3 })
    expect(captured).toMatchObject({ dataType: '02', merchantType: 1, current: 1, pageSize: 100 })
    expect(captured?.conditionList).toEqual([
      { type: 4, field: 'hs_code', content: ['29309020'] },
      { type: 2, field: 'query_date', content: ['2025-01-01', '2025-12-31'] },
      { type: 1, field: 'destination_country_code', content: ['PE'] },
    ])
  })

  it('采购商聚合失败时用贸易明细汇总兜底', async () => {
    const base = await listen(async (request, response) => {
      await readBody(request)
      if (request.url?.includes('merchantAnalysisList')) {
        response.writeHead(500, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ code: 500, message: '聚合服务暂不可用' }))
        return
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify({
          code: 200,
          data: {
            total: 2,
            records: [
              { consigneeName: 'Trade Buyer', destinationCountryName: '加纳', cargoValueUsd: 300, queryDate: '2026-03-01' },
              { consigneeName: 'Trade Buyer', destinationCountryName: '加纳', cargoValueUsd: 200, queryDate: '2026-04-01' },
            ],
          },
        }),
      )
    })
    const service = new TradeAiService({ token: 'token-2', apiBase: base })
    const result = await service.query({
      hsCode: '29309020',
      dateFrom: '2025-01-01',
      dateTo: '2025-12-31',
      limit: 100,
    })
    expect(result.source).toBe('trade')
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]).toMatchObject({ name: 'Trade Buyer', country: '加纳', count: 2, amountUsd: 500 })
    expect(result.warnings[0]).toContain('采购商聚合失败')
  })
})
