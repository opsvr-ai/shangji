import { BrowserWindow, nativeImage, shell } from 'electron'
import { renderIcon } from './services/icon'

export interface MainWindowOptions {
  preload: string
  rendererFile: string
  devUrl?: string
  onCloseToTray: () => boolean
  width?: number
  height?: number
  showOnReady?: boolean
}

export function createMainWindow(options: MainWindowOptions): BrowserWindow {
  const window = new BrowserWindow({
    width: options.width ?? 1440,
    height: options.height ?? 900,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    title: '商机运营台',
    backgroundColor: '#f2f5f7',
    icon: nativeImage.createFromBuffer(renderIcon()),
    autoHideMenuBar: true,
    webPreferences: {
      preload: options.preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: true,
    },
  })
  window.setMenuBarVisibility(false)

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const allowed = options.devUrl ? url.startsWith(options.devUrl) : url.startsWith('file://')
    if (!allowed) {
      event.preventDefault()
      if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    }
  })

  window.on('close', (event) => {
    if (options.onCloseToTray()) {
      event.preventDefault()
      window.hide()
    }
  })

  if (options.devUrl) void window.loadURL(options.devUrl)
  else void window.loadFile(options.rendererFile)

  window.once('ready-to-show', () => {
    if (options.showOnReady !== false) window.show()
  })
  return window
}
