import { constants, createPublicKey, publicEncrypt } from 'node:crypto'

/**
 * 易查云账号密码登录（纯 Node 实现，不依赖 Electron）。
 *
 * 和站点登录页完全一致：密码先用 1024 位 RSA 公钥按 PKCS#1 v1.5 填充加密，
 * 再 POST `/cliBms/auth/login`（`{ userName, password }`）换 accessToken。
 * 放在独立模块里，是为了能在单测和命令行自检里直接跑，不用起 Electron 窗口。
 */

/**
 * g3.trade-ai.com 登录页使用的 RSA 公钥（SubjectPublicKeyInfo / DER / Base64）。
 * 站点改版换公钥时，只需替换这里。
 */
export const YICHAYUN_PUBLIC_KEY =
  'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDdNhzg1H6oMZA18Zb371HNmqLeQoqKBTAT+TN8dqx' +
  'Hs1rjCXt9gIPJ3sqitsEABg0eEaLNbVv9vAeot7XL6MkTNOAYzUJTSw5VIPQdSMAu8YMHUuWFZnQ86c' +
  '9gXmAAy5wHzRl1XMeLQ81ZTU8GXPGTYKLWWjBsYG7UDOb05BMBPQIDAQAB'

export const DEFAULT_API_BASE = 'https://g3.trade-ai.com/cli'
export const LOGIN_PATH = '/cliBms/auth/login'

export const LOGIN_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36 LeadOps/0.2'

export class YichayunLoginError extends Error {}

export interface LoginOptions {
  apiBase?: string
  publicKey?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export interface LoginResult {
  token: string
  /** accessToken 里的 exp（毫秒时间戳）；解析不出就是 0，按「服务端返回 401 再重登」处理。 */
  expiresAt: number
}

/** RSAES-PKCS1-v1_5 加密密码，和前端 JSEncrypt 的结果可直接互换。 */
export function encryptLoginPassword(
  password: string,
  publicKey: string = YICHAYUN_PUBLIC_KEY,
): string {
  const plain = Buffer.from(String(password || ''), 'utf8')
  if (!plain.length) throw new YichayunLoginError('易查云密码为空')
  const key = createPublicKey({
    key: Buffer.from(publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  })
  if (key.asymmetricKeyType !== 'rsa') {
    throw new YichayunLoginError('易查云登录公钥不是 RSA 公钥')
  }
  const bits = Number(key.asymmetricKeyDetails?.modulusLength || 0)
  const maxBytes = Math.floor(bits / 8) - 11
  if (bits && plain.length > maxBytes) {
    throw new YichayunLoginError(`密码超过 ${maxBytes} 字节，无法用易查云 ${bits} 位公钥加密`)
  }
  const cipher = publicEncrypt(
    { key, padding: constants.RSA_PKCS1_PADDING },
    plain,
  )
  return cipher.toString('base64')
}

/** 从 JWT 里读 exp；不是 JWT 或没有 exp 时返回 0。 */
export function tokenExpiryMs(token: string): number {
  const text = String(token || '').trim()
  const parts = text.split('.')
  if (parts.length < 2) return 0
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    ) as { exp?: number }
    const exp = Number(payload?.exp)
    if (!Number.isFinite(exp) || exp <= 0) return 0
    return exp * 1000
  } catch {
    return 0
  }
}

/** 登录接口返回里可能有 `token`，也可能在 `data.accessToken` / `data.token`。 */
export function extractToken(payload: unknown): string {
  const root = (payload || {}) as Record<string, unknown>
  const data = (root.data && typeof root.data === 'object' ? root.data : {}) as Record<string, unknown>
  const raw = root.token ?? data.accessToken ?? data.token ?? data.access_token
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return ''
  return text.startsWith('Bearer ') ? text.slice(7).trim() : text
}

function errorFromPayload(payload: unknown, status: number): YichayunLoginError {
  const root = (payload || {}) as Record<string, unknown>
  const code = Number(root.code)
  const message = String(root.message ?? root.msg ?? '').trim()
  if (code === 10002 || /username|password|账号|密码/i.test(message)) {
    return new YichayunLoginError('易查云账号或密码不正确（请用网页登录用的那组账号）')
  }
  if (code === 10003) {
    return new YichayunLoginError('易查云登录被站点拒绝（10003），可能需要在网页端完成验证')
  }
  return new YichayunLoginError(
    `易查云登录未返回 token（HTTP ${status}${message ? `：${message}` : code ? `，code ${code}` : ''}）`,
  )
}

/**
 * 账号密码换 accessToken。失败抛 `YichayunLoginError`，消息可直接展示给用户。
 * 只在本机主进程里调用，密码不会写日志。
 */
export async function loginWithPassword(
  user: string,
  password: string,
  options: LoginOptions = {},
): Promise<LoginResult> {
  const account = String(user || '').trim()
  if (!account) throw new YichayunLoginError('易查云账号为空')
  const apiBase = String(options.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '')
  const doFetch = options.fetchImpl || fetch
  const body = JSON.stringify({
    userName: account,
    password: encryptLoginPassword(password, options.publicKey || YICHAYUN_PUBLIC_KEY),
  })

  let response: Response
  try {
    response = await doFetch(`${apiBase}${LOGIN_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept-language': 'zh-CN',
        origin: 'https://g3.trade-ai.com',
        referer: 'https://g3.trade-ai.com/login',
        'user-agent': LOGIN_UA,
      },
      body,
      signal: AbortSignal.timeout(Math.min(120000, Math.max(5000, options.timeoutMs || 30000))),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new YichayunLoginError(`连不上易查云登录接口：${reason}`)
  }

  const text = await response.text()
  let payload: unknown = null
  try {
    payload = JSON.parse(text)
  } catch {
    throw new YichayunLoginError(`易查云登录接口返回了非 JSON 响应（HTTP ${response.status}）`)
  }

  const token = extractToken(payload)
  if (token) return { token, expiresAt: tokenExpiryMs(token) }
  throw errorFromPayload(payload, response.status)
}
