/**
 * Contrato IPC entre renderer y main del kiosko.
 * El renderer no tiene red: todo (token, SSE, impresión) pasa por main.
 * Los tipos de datos del servidor vienen del OpenAPI (@comedor/api-types), no se duplican.
 */
import type { Schemas } from '@comedor/api-types'

export type KioskState = Schemas['KioskStateOut']
export type Registration = Schemas['RegistrationOut']
export type Ticket = Schemas['TicketOut']
export type ShiftInfo = Schemas['ShiftOut']

export const IPC = {
  getAppInfo: 'app:getInfo',
  quit: 'app:quit',
  openSetup: 'kiosk:openSetup',
  getSnapshot: 'kiosk:getSnapshot',
  snapshot: 'kiosk:snapshot',
  register: 'kiosk:register',
  visitor: 'kiosk:visitor',
  setupVerifyAdmin: 'setup:verifyAdmin',
  setupGetConfig: 'setup:getConfig',
  setupListPrinters: 'setup:listPrinters',
  setupSave: 'setup:save',
  setupTestPrint: 'setup:testPrint',
  setupLock: 'setup:lock'
} as const

export interface AppInfo {
  version: string
  windowed: boolean
  platform: string
}

export type ConnectionState = 'unconfigured' | 'connecting' | 'online' | 'offline' | 'unauthorized'
export type PrinterMode = 'driver' | 'pdf' | 'escpos'

export interface PrinterStatus {
  state: 'unknown' | 'ready' | 'error'
  detail: string | null
}

export interface KioskSnapshot {
  connection: ConnectionState
  printer: PrinterStatus
  state: KioskState | null
  /** hora del servidor − hora local (ms): el reloj del kiosko muestra la del servidor. */
  serverOffsetMs: number
}

export interface PrintOutcome {
  ok: boolean
  error: string | null
}

export type RegisterResponse =
  | { kind: 'result'; result: Registration; print: PrintOutcome | null }
  | { kind: 'offline' }
  | { kind: 'unauthorized' }

export interface PublicConfig {
  serverUrl: string
  hasToken: boolean
  printerName: string
  printerMode: PrinterMode
}

export interface SetupSaveInput {
  /** null = conservar el token guardado. */
  token: string | null
  printerName: string
  printerMode: PrinterMode
}

export interface PrinterInfo {
  name: string
  displayName: string
  isDefault: boolean
}

export interface ActionResult {
  ok: boolean
  error: string | null
}

export interface KioskApi {
  getAppInfo(): Promise<AppInfo>
  getSnapshot(): Promise<KioskSnapshot>
  onSnapshot(cb: (s: KioskSnapshot) => void): () => void
  onOpenSetup(cb: () => void): () => void
  register(employeeNumber: string): Promise<RegisterResponse>
  registerVisitor(pin: string, visitorName: string | null): Promise<RegisterResponse>
  setup: {
    verifyAdmin(serverUrl: string, username: string, password: string): Promise<ActionResult>
    getConfig(): Promise<PublicConfig>
    listPrinters(): Promise<PrinterInfo[]>
    save(input: SetupSaveInput): Promise<ActionResult & { deviceName?: string }>
    testPrint(printerName: string, printerMode: PrinterMode): Promise<ActionResult>
    lock(): Promise<void>
    quit(): Promise<void>
  }
}
