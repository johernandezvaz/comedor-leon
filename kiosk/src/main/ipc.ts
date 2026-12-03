/** Handlers IPC del kiosko. Todo payload se valida con zod; la configuración exige desbloqueo previo. */
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import {
  IPC,
  type ActionResult,
  type AppInfo,
  type KioskState,
  type PrinterInfo,
  type PublicConfig
} from '../shared/ipc'
import { saveConfig, toPublic, type KioskConfig } from './config'
import { apiRequest, HttpError, normalizeServerUrl, OfflineError } from './http'
import type { KioskService } from './kioskService'
import type { PrinterService } from './printer/printerService'
import { sampleTicket } from './printer/ticketHtml'

const UNLOCK_MS = 10 * 60_000

const RegisterSchema = z.object({ employeeNumber: z.string().regex(/^[0-9]{1,8}$/) })
const VisitorSchema = z.object({
  pin: z.string().regex(/^[0-9]{1,12}$/),
  visitorName: z.string().max(120).nullable()
})
const VerifySchema = z.object({
  serverUrl: z.string().max(200),
  username: z.string().min(1).max(50),
  password: z.string().min(1).max(200)
})
const ModeSchema = z.enum(['driver', 'pdf', 'escpos'])
const SaveSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^cmd_[A-Za-z0-9_-]{20,100}$/, 'El token debe empezar con cmd_')
    .nullable(),
  printerName: z.string().max(200),
  printerMode: ModeSchema
})
const TestPrintSchema = z.object({ printerName: z.string().max(200), printerMode: ModeSchema })

function fail(e: unknown): ActionResult {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? 'Datos inválidos' }
  if (e instanceof OfflineError) return { ok: false, error: 'No se pudo conectar con el servidor.' }
  if (e instanceof Error) return { ok: false, error: e.message }
  return { ok: false, error: String(e) }
}

export function registerIpc(opts: {
  windowed: boolean
  kiosk: KioskService
  printer: PrinterService
  getWindow: () => BrowserWindow | null
  onQuit: () => void
}): void {
  const { kiosk, printer } = opts
  let unlockedUntil = 0
  let verifiedServerUrl = ''

  /** Solo la ventana del kiosko puede invocar. */
  const fromKiosk = (e: IpcMainInvokeEvent): void => {
    if (e.sender !== opts.getWindow()?.webContents) throw new Error('Origen IPC no permitido')
  }
  const requireUnlocked = (e: IpcMainInvokeEvent): void => {
    fromKiosk(e)
    if (Date.now() > unlockedUntil) throw new Error('La configuración está bloqueada. Vuelva a identificarse.')
  }

  ipcMain.handle(IPC.getAppInfo, (e): AppInfo => {
    fromKiosk(e)
    return { version: app.getVersion(), windowed: opts.windowed, platform: process.platform }
  })

  ipcMain.handle(IPC.getSnapshot, (e) => {
    fromKiosk(e)
    return kiosk.snapshot
  })

  ipcMain.handle(IPC.register, (e, raw: unknown) => {
    fromKiosk(e)
    const { employeeNumber } = RegisterSchema.parse(raw)
    return kiosk.register(employeeNumber)
  })

  ipcMain.handle(IPC.visitor, (e, raw: unknown) => {
    fromKiosk(e)
    const { pin, visitorName } = VisitorSchema.parse(raw)
    return kiosk.registerVisitor(pin, visitorName?.trim() || null)
  })

  // --- configuración protegida ---------------------------------------------

  ipcMain.handle(IPC.setupVerifyAdmin, async (e, raw: unknown): Promise<ActionResult> => {
    fromKiosk(e)
    try {
      const body = VerifySchema.parse(raw)
      const url = normalizeServerUrl(body.serverUrl)
      await apiRequest(url, '/api/kiosk/setup/verify-admin', {
        method: 'POST',
        body: { username: body.username, password: body.password }
      })
      verifiedServerUrl = url
      unlockedUntil = Date.now() + UNLOCK_MS
      return { ok: true, error: null }
    } catch (err) {
      unlockedUntil = 0
      if (err instanceof HttpError) return { ok: false, error: err.message }
      return fail(err)
    }
  })

  ipcMain.handle(IPC.setupGetConfig, (e): PublicConfig => {
    requireUnlocked(e)
    const cfg = kiosk.getConfig()
    // Si cambió de servidor, el token guardado no sirve para el nuevo.
    const sameServer = cfg.serverUrl === verifiedServerUrl
    return { ...toPublic(cfg), serverUrl: verifiedServerUrl, hasToken: sameServer && Boolean(cfg.token) }
  })

  ipcMain.handle(IPC.setupListPrinters, (e): Promise<PrinterInfo[]> => {
    requireUnlocked(e)
    return printer.listPrinters()
  })

  ipcMain.handle(IPC.setupSave, async (e, raw: unknown): Promise<ActionResult & { deviceName?: string }> => {
    requireUnlocked(e)
    try {
      const body = SaveSchema.parse(raw)
      const current = kiosk.getConfig()
      const token = body.token ?? (current.serverUrl === verifiedServerUrl ? current.token : null)
      if (!token) return { ok: false, error: 'Capture el token del dispositivo (Ajustes › Dispositivos en la web).' }
      // El token se prueba contra el servidor antes de guardarlo.
      const state = await apiRequest<KioskState>(verifiedServerUrl, '/api/kiosk/state', { token }).catch((err) => {
        if (err instanceof HttpError && err.status === 401) throw new Error('El token no es válido o fue revocado.')
        throw err
      })
      const next: KioskConfig = {
        serverUrl: verifiedServerUrl,
        token,
        printerName: body.printerName,
        printerMode: body.printerMode
      }
      saveConfig(next)
      kiosk.applyConfig(next)
      return { ok: true, error: null, deviceName: state.device_name }
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle(IPC.setupTestPrint, async (e, raw: unknown): Promise<ActionResult> => {
    requireUnlocked(e)
    try {
      const s = TestPrintSchema.parse(raw)
      return await printer.print(sampleTicket(new Date()), s)
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle(IPC.setupLock, (e) => {
    fromKiosk(e)
    unlockedUntil = 0
  })

  ipcMain.handle(IPC.quit, (e) => {
    requireUnlocked(e)
    opts.onQuit()
  })
}
