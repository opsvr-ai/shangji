/** 与 Electron 无关的平台判断，便于在任意系统上单测 macOS 分支。 */

export interface LoginItemConfig {
  openAtLogin: boolean
  args?: string[]
}

/**
 * Windows 需要显式带 --hidden；macOS 的登录项由系统拉起，参数不可靠，
 * 改为启动后用 wasOpenedAtLogin 判断是否隐藏窗口。
 */
export function loginItemConfig(platform: string, enabled: boolean): LoginItemConfig {
  if (platform === 'darwin') return { openAtLogin: enabled }
  return { openAtLogin: enabled, args: enabled ? ['--hidden'] : [] }
}

export function shouldStartHidden(input: {
  platform: string
  argv: string[]
  wasOpenedAtLogin: boolean
}): boolean {
  if (input.argv.includes('--hidden')) return true
  return input.platform === 'darwin' && input.wasOpenedAtLogin
}

/** macOS 菜单栏图标用模板图，系统会按深浅色自动反相。 */
export function usesTemplateTray(platform: string): boolean {
  return platform === 'darwin'
}
