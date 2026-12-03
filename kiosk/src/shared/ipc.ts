/**
 * Contrato IPC entre renderer y main del kiosko.
 * El renderer no tiene red: todo pasa por main (token, SSE, impresión).
 */
export const IPC = {
  getAppInfo: 'app:getInfo',
  /** main → renderer: se presionó Ctrl+Shift+A (abre la configuración protegida). */
  openSetup: 'kiosk:openSetup'
} as const

export interface AppInfo {
  version: string
  windowed: boolean
  platform: string
}

export interface KioskApi {
  getAppInfo(): Promise<AppInfo>
  /** Se suscribe a Ctrl+Shift+A; devuelve la función para cancelar. */
  onOpenSetup(cb: () => void): () => void
}
