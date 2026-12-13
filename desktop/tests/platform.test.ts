import { describe, expect, it } from 'vitest'
import { loginItemConfig, shouldStartHidden, usesTemplateTray } from '../electron/shared/platform'

describe('macOS 平台适配', () => {
  it('登录项：Windows 带 --hidden，macOS 不带参数', () => {
    expect(loginItemConfig('win32', true)).toEqual({ openAtLogin: true, args: ['--hidden'] })
    expect(loginItemConfig('win32', false)).toEqual({ openAtLogin: false, args: [] })
    expect(loginItemConfig('darwin', true)).toEqual({ openAtLogin: true })
    expect(loginItemConfig('darwin', false)).toEqual({ openAtLogin: false })
  })

  it('启动隐藏：显式 --hidden 或 macOS 登录启动', () => {
    expect(shouldStartHidden({ platform: 'win32', argv: ['app', '--hidden'], wasOpenedAtLogin: false })).toBe(true)
    expect(shouldStartHidden({ platform: 'darwin', argv: ['app'], wasOpenedAtLogin: true })).toBe(true)
    expect(shouldStartHidden({ platform: 'darwin', argv: ['app'], wasOpenedAtLogin: false })).toBe(false)
    expect(shouldStartHidden({ platform: 'win32', argv: ['app'], wasOpenedAtLogin: true })).toBe(false)
  })

  it('只有 macOS 使用菜单栏模板图', () => {
    expect(usesTemplateTray('darwin')).toBe(true)
    expect(usesTemplateTray('win32')).toBe(false)
  })
})
