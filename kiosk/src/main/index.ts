import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, session } from 'electron'
import { IPC, type AppInfo } from '../shared/ipc'

/** `--windowed` o COMEDOR_WINDOWED=1: kiosko en ventana normal para pruebas. */
const windowed = process.argv.includes('--windowed') || process.env.COMEDOR_WINDOWED === '1'

let kioskWindow: BrowserWindow | null = null

function createKioskWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1366,
    height: 768,
    show: false,
    kiosk: !windowed,
    fullscreen: !windowed,
    autoHideMenuBar: true,
    backgroundColor: '#0e254e', // primary (antes de que cargue el CSS)
    title: 'Comedor',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win.show())

  // Ctrl+Shift+A → configuración protegida (paso 3). Se intercepta en la ventana,
  // sin globalShortcut, para no robar el atajo al resto del sistema.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'a') {
      event.preventDefault()
      win.webContents.send(IPC.openSetup)
    }
  })

  // El kiosko nunca navega ni abre ventanas.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

function registerIpc(): void {
  ipcMain.handle(IPC.getAppInfo, (): AppInfo => ({
    version: app.getVersion(),
    windowed,
    platform: process.platform
  }))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (kioskWindow) {
      if (kioskWindow.isMinimized()) kioskWindow.restore()
      kioskWindow.focus()
    }
  })

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    // Ningún permiso del navegador (cámara, micrófono, notificaciones…).
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
    registerIpc()
    kioskWindow = createKioskWindow()
    kioskWindow.on('closed', () => (kioskWindow = null))
  })

  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  app.on('window-all-closed', () => app.quit())
}
