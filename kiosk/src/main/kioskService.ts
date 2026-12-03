/**
 * Coordina la tablet: heartbeat cada 10 s, SSE (reimpresiones y cambios), registros e impresión.
 * Emite 'snapshot' cada vez que cambia algo que la UI muestra.
 */
import { EventEmitter } from 'node:events'
import { app } from 'electron'
import type {
  ConnectionState,
  KioskSnapshot,
  KioskState,
  PrinterStatus,
  PrintOutcome,
  Registration,
  RegisterResponse,
  Ticket
} from '../shared/ipc'
import { isConfigured, type KioskConfig } from './config'
import { apiRequest, HttpError, OfflineError } from './http'
import type { PrinterService } from './printer/printerService'
import { streamSse, type SseMessage } from './sse'

export const HEARTBEAT_MS = 10_000
const SSE_BACKOFF_MIN_MS = 2_000
const SSE_BACKOFF_MAX_MS = 30_000

const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(t)
      resolve()
    })
  })

export class KioskService extends EventEmitter {
  private snap: KioskSnapshot = {
    connection: 'unconfigured',
    printer: { state: 'unknown', detail: null },
    state: null,
    serverOffsetMs: 0
  }
  private heartbeatTimer: NodeJS.Timeout | null = null
  private sseAbort: AbortController | null = null

  constructor(
    private config: KioskConfig,
    private readonly printer: PrinterService
  ) {
    super()
  }

  get snapshot(): KioskSnapshot {
    return this.snap
  }

  getConfig(): KioskConfig {
    return this.config
  }

  private patch(p: Partial<KioskSnapshot>): void {
    this.snap = { ...this.snap, ...p }
    this.emit('snapshot', this.snap)
  }

  private setConnection(c: ConnectionState): void {
    if (this.snap.connection !== c) this.patch({ connection: c })
  }

  // --- ciclo de vida ---------------------------------------------------------

  start(): void {
    this.stop()
    if (!isConfigured(this.config)) {
      this.patch({ connection: 'unconfigured', state: null })
      void this.refreshPrinter()
      return
    }
    this.patch({ connection: 'connecting' })
    void this.heartbeat()
    this.heartbeatTimer = setInterval(() => void this.heartbeat(), HEARTBEAT_MS)
    this.sseAbort = new AbortController()
    void this.sseLoop(this.sseAbort.signal)
  }

  stop(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
    this.heartbeatTimer = null
    this.sseAbort?.abort()
    this.sseAbort = null
  }

  applyConfig(cfg: KioskConfig): void {
    this.config = cfg
    this.start()
  }

  // --- servidor --------------------------------------------------------------

  private request<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
    return apiRequest<T>(this.config.serverUrl, path, { method, body, token: this.config.token })
  }

  private async refreshPrinter(): Promise<PrinterStatus> {
    const printer = await this.printer.status()
    if (printer.state !== this.snap.printer.state || printer.detail !== this.snap.printer.detail) {
      this.patch({ printer })
    }
    return printer
  }

  async heartbeat(): Promise<void> {
    const printer = await this.refreshPrinter()
    const started = Date.now()
    try {
      const state = await this.request<KioskState>('/api/kiosk/heartbeat', 'POST', {
        printer_status: printer.state === 'ready' ? 'READY' : printer.state === 'error' ? 'ERROR' : 'UNKNOWN',
        printer_detail: printer.detail,
        app_version: app.getVersion()
      })
      // Hora del servidor compensando la mitad del viaje de ida y vuelta.
      const rtt = Date.now() - started
      const offset = Date.parse(state.server_time) + rtt / 2 - Date.now()
      this.patch({ connection: 'online', state, serverOffsetMs: Math.round(offset) })
    } catch (e) {
      this.handleError(e)
    }
  }

  private handleError(e: unknown): void {
    if (e instanceof HttpError && e.status === 401) this.setConnection('unauthorized')
    else if (e instanceof OfflineError) this.setConnection('offline')
    else this.setConnection('offline')
  }

  private async sseLoop(signal: AbortSignal): Promise<void> {
    let backoff = SSE_BACKOFF_MIN_MS
    while (!signal.aborted) {
      try {
        await streamSse(
          new URL('/api/kiosk/events', this.config.serverUrl).toString(),
          this.config.token ?? '',
          (m) => {
            backoff = SSE_BACKOFF_MIN_MS
            this.onEvent(m)
          },
          signal
        )
      } catch (e) {
        this.handleError(e)
      }
      await sleep(backoff, signal)
      backoff = Math.min(backoff * 2, SSE_BACKOFF_MAX_MS)
    }
  }

  private onEvent(m: SseMessage): void {
    if (m.event === 'print_job') {
      const { id } = JSON.parse(m.data) as { id: number }
      void this.reprint(id)
    } else if (m.event === 'state_changed' || m.event === 'hello') {
      void this.heartbeat()
    } else if (m.event === 'revoked' || m.event === 'unauthorized') {
      this.setConnection('unauthorized')
    }
  }

  // --- registro e impresión --------------------------------------------------

  private async printAndReport(ticket: Ticket): Promise<PrintOutcome> {
    const outcome = await this.printer.print(ticket)
    const path = outcome.ok
      ? `/api/kiosk/records/${ticket.record_id}/printed`
      : `/api/kiosk/records/${ticket.record_id}/print-failed`
    // Si el reporte falla, el registro igual existe; queda pendiente para revisión en la web.
    await this.request(path, 'POST', outcome.ok ? undefined : { error: outcome.error ?? 'Error de impresión' }).catch(
      () => undefined
    )
    if (!outcome.ok) void this.refreshPrinter()
    return outcome
  }

  private async submit(path: string, body: unknown): Promise<RegisterResponse> {
    if (this.snap.connection === 'unauthorized') return { kind: 'unauthorized' }
    let result: Registration
    try {
      result = await this.request<Registration>(path, 'POST', body)
    } catch (e) {
      this.handleError(e)
      const now = this.snap.connection as ConnectionState
      return now === 'unauthorized' ? { kind: 'unauthorized' } : { kind: 'offline' }
    }
    if ((this.snap.connection as ConnectionState) !== 'online') void this.heartbeat()
    const print = result.outcome === 'SUCCESS' && result.ticket ? await this.printAndReport(result.ticket) : null
    if (result.outcome === 'LOCKED' || result.outcome === 'WRONG_PIN') void this.heartbeat()
    return { kind: 'result', result, print }
  }

  register(employeeNumber: string): Promise<RegisterResponse> {
    return this.submit('/api/kiosk/register', { employee_number: employeeNumber })
  }

  registerVisitor(pin: string, visitorName: string | null): Promise<RegisterResponse> {
    return this.submit('/api/kiosk/visitor', { pin, visitor_name: visitorName })
  }

  private async reprint(jobId: number): Promise<void> {
    try {
      const ticket = await this.request<Ticket>(`/api/kiosk/print-jobs/${jobId}`)
      const outcome = await this.printer.print(ticket)
      await this.request(`/api/kiosk/print-jobs/${jobId}/result`, 'POST', outcome)
    } catch (e) {
      // Si no se pudo confirmar, el trabajo sigue PENDING/SENT y se reenvía al reconectar el SSE.
      this.handleError(e)
    }
  }
}
