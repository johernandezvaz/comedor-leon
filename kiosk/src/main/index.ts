import { join } from 'node:path'
import { app, BrowserWindow, Menu, powerSaveBlocker, session } from 'electron'
import { IPC } from '../shared/ipc'
import { loadConfig } from './config'
import { registerIpc } from './ipc'
import { KioskService } from './kioskService'
import { PrinterService } from './printer/printerService'

/** `--windowed` o COMEDOR_WINDOWED=1: kiosko en ventana normal para pruebas. */
const windowed = process.argv.includes('--windowed') || process.env.COMEDOR_WINDOWED === '1'

let kioskWindow: BrowserWindow | null = null
let allowQuit = false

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

  // Ctrl+Shift+A → configuración protegida. Se intercepta en la ventana, sin globalShortcut.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'a') {
      event.preventDefault()
      win.webContents.send(IPC.openSetup)
    }
  })

  // En modo kiosko no se cierra con Alt+F4: solo desde la configuración protegida.
  win.on('close', (e) => {
    if (!windowed && !allowQuit) e.preventDefault()
  })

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
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))

    // La pantalla del comedor no se apaga ni se suspende.
    powerSaveBlocker.start('prevent-display-sleep')
    // Arranque automático con Windows (solo instalado; en desarrollo no).
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true })

    let config = loadConfig()
    const printer = new PrinterService(
      () => ({ printerName: config.printerName, printerMode: config.printerMode }),
      () => kioskWindow?.webContents ?? null
    )
    const kiosk = new KioskService(config, printer)
    kiosk.on('snapshot', (s) => kioskWindow?.webContents.send(IPC.snapshot, s))
    const applyConfig = kiosk.applyConfig.bind(kiosk)
    kiosk.applyConfig = (cfg) => {
      config = cfg
      applyConfig(cfg)
    }

    registerIpc({
      windowed,
      kiosk,
      printer,
      getWindow: () => kioskWindow,
      onQuit: () => {
        allowQuit = true
        app.quit()
      }
    })

    kioskWindow = createKioskWindow()
    kioskWindow.on('closed', () => (kioskWindow = null))
    kiosk.start()
  })

  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  app.on('before-quit', () => {
    allowQuit = true
  })
  app.on('window-all-closed', () => app.quit())
}
