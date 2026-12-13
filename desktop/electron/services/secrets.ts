import { safeStorage } from 'electron'
import { logger } from '../logger'

export interface SecretBox {
  encrypt(plain: string): string
  decrypt(payload: string): string
}

const PREFIX = 'enc:v1:'

/**
 * 授权码加密：走 safeStorage（Windows DPAPI / macOS Keychain）。
 * 极端情况下系统安全存储不可用（非交互会话）时退化为 base64，并在日志里明确告警。
 */
export function createElectronSecretBox(): SecretBox {
  let warned = false
  return {
    encrypt(plain: string): string {
      if (!plain) return ''
      if (safeStorage.isEncryptionAvailable()) {
        return PREFIX + safeStorage.encryptString(plain).toString('base64')
      }
      if (!warned) {
        warned = true
        logger.warn('safeStorage 不可用，授权码以 base64 存储（不加密）')
      }
      return PREFIX + Buffer.from(plain, 'utf8').toString('base64')
    },
    decrypt(payload: string): string {
      if (!payload) return ''
      if (!payload.startsWith(PREFIX)) return payload
      const buffer = Buffer.from(payload.slice(PREFIX.length), 'base64')
      try {
        return safeStorage.decryptString(buffer)
      } catch {
        return buffer.toString('utf8')
      }
    },
  }
}

/** 测试/无 Electron 环境用：不加密，只保持接口一致。 */
export function createPlainSecretBox(): SecretBox {
  return {
    encrypt: (plain: string) => (plain ? PREFIX + Buffer.from(plain, 'utf8').toString('base64') : ''),
    decrypt: (payload: string) =>
      payload.startsWith(PREFIX) ? Buffer.from(payload.slice(PREFIX.length), 'base64').toString('utf8') : payload,
  }
}
