/** Configuración local de la tablet (userData/kiosk-config.json). El token va cifrado con safeStorage (DPAPI). */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app, safeStorage } from 'electron'
import { z } from 'zod'
import type { PrinterMode, PublicConfig } from '../shared/ipc'

const StoredSchema = z.object({
  serverUrl: z.string().default(''),
  tokenEnc: z.string().nullable().default(null),
  printerName: z.string().default(''),
  printerMode: z.enum(['driver', 'pdf', 'escpos']).optional()
})

export interface KioskConfig {
  serverUrl: string
  token: string | null
  printerName: string
  printerMode: PrinterMode
}

function file(): string {
  return join(app.getPath('userData'), 'kiosk-config.json')
}

/** En producción imprime con el driver de Windows; en desarrollo genera PDF. */
export function defaultPrinterMode(): PrinterMode {
  return app.isPackaged ? 'driver' : 'pdf'
}

export function loadConfig(): KioskConfig {
  let stored = StoredSchema.parse({})
  try {
    if (existsSync(file())) stored = StoredSchema.parse(JSON.parse(readFileSync(file(), 'utf-8')))
  } catch {
    // Archivo dañado: se trata como sin configurar.
  }
  let token: string | null = null
  if (stored.tokenEnc && safeStorage.isEncryptionAvailable()) {
    try {
      token = safeStorage.decryptString(Buffer.from(stored.tokenEnc, 'base64'))
    } catch {
      token = null
    }
  }
  return {
    serverUrl: stored.serverUrl,
    token,
    printerName: stored.printerName,
    printerMode: stored.printerMode ?? defaultPrinterMode()
  }
}

export function saveConfig(cfg: KioskConfig): void {
  if (cfg.token && !safeStorage.isEncryptionAvailable()) {
    throw new Error('El sistema no permite cifrar el token (safeStorage no disponible).')
  }
  const stored = {
    serverUrl: cfg.serverUrl,
    tokenEnc: cfg.token ? safeStorage.encryptString(cfg.token).toString('base64') : null,
    printerName: cfg.printerName,
    printerMode: cfg.printerMode
  }
  mkdirSync(dirname(file()), { recursive: true })
  const tmp = `${file()}.tmp`
  writeFileSync(tmp, JSON.stringify(stored, null, 2), 'utf-8')
  renameSync(tmp, file()) // escritura atómica
}

export function isConfigured(cfg: KioskConfig): boolean {
  return Boolean(cfg.serverUrl && cfg.token)
}

export function toPublic(cfg: KioskConfig): PublicConfig {
  return {
    serverUrl: cfg.serverUrl,
    hasToken: Boolean(cfg.token),
    printerName: cfg.printerName,
    printerMode: cfg.printerMode
  }
}
