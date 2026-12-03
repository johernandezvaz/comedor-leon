/**
 * PrinterService con tres modos:
 *  - driver (producción): HTML en ventana oculta → webContents.print silencioso con el driver de Windows.
 *  - pdf (desarrollo): PDF de 80 mm en userData/tickets/ y se abre.
 *  - escpos: stub (ver escpos.ts).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, shell, type WebContents } from 'electron'
import type { PrinterInfo, PrinterMode, PrinterStatus, PrintOutcome, Ticket } from '../../shared/ipc'
import { printEscpos } from './escpos'
import { ticketLogoDataUrl } from './logo'
import { buildTicketHtml, PAPER_WIDTH_MM } from './ticketHtml'

const PX_PER_MM = 96 / 25.4
const PRINT_TIMEOUT_MS = 20_000

export interface PrinterSettings {
  printerName: string
  printerMode: PrinterMode
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(t)
        reject(e instanceof Error ? e : new Error(String(e)))
      }
    )
  })
}

/** Ventana oculta con el ticket; devuelve su alto en mm. */
async function renderTicket(ticket: Ticket): Promise<{ win: BrowserWindow; heightMm: number }> {
  const win = new BrowserWindow({
    show: false,
    width: Math.ceil(PAPER_WIDTH_MM * PX_PER_MM),
    height: 1200,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  const html = buildTicketHtml(ticket, ticketLogoDataUrl())
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  const px = (await win.webContents.executeJavaScript('document.body.scrollHeight')) as number
  return { win, heightMm: Math.ceil(px / PX_PER_MM) + 1 }
}

export class PrinterService {
  /** Serializa las impresiones: nunca dos tickets a la vez. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly settings: () => PrinterSettings,
    private readonly printerHost: () => WebContents | null
  ) {}

  async listPrinters(): Promise<PrinterInfo[]> {
    const wc = this.printerHost()
    if (!wc) return []
    const list = await wc.getPrintersAsync()
    // Electron ya no expone isDefault; algunos drivers lo reportan en options['is-default'].
    return list.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: (p.options as Record<string, string> | undefined)?.['is-default'] === 'true'
    }))
  }

  async status(s: PrinterSettings = this.settings()): Promise<PrinterStatus> {
    if (s.printerMode === 'pdf') return { state: 'ready', detail: 'Modo PDF (desarrollo)' }
    if (s.printerMode === 'escpos') return { state: 'error', detail: 'Modo ESC/POS no implementado' }
    const printers = await this.listPrinters()
    if (!s.printerName) {
      // Sin nombre: se usa la predeterminada de Windows.
      return printers.length > 0
        ? { state: 'ready', detail: 'Impresora predeterminada de Windows' }
        : { state: 'error', detail: 'No hay impresoras instaladas' }
    }
    const found = printers.find((p) => p.name === s.printerName)
    if (!found) return { state: 'error', detail: `No se encuentra "${s.printerName}"` }
    return { state: 'ready', detail: found.displayName }
  }

  print(ticket: Ticket, s: PrinterSettings = this.settings()): Promise<PrintOutcome> {
    const job = this.queue.then(() => this.printNow(ticket, s))
    this.queue = job.catch(() => undefined)
    return job
  }

  private async printNow(ticket: Ticket, s: PrinterSettings): Promise<PrintOutcome> {
    if (s.printerMode === 'escpos') return printEscpos(ticket, s.printerName)
    let win: BrowserWindow | null = null
    try {
      const rendered = await renderTicket(ticket)
      win = rendered.win
      if (s.printerMode === 'pdf') await this.toPdf(win, ticket, rendered.heightMm)
      else await this.toDriver(win, s.printerName, rendered.heightMm)
      return { ok: true, error: null }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    } finally {
      win?.destroy()
    }
  }

  private async toPdf(win: BrowserWindow, ticket: Ticket, heightMm: number): Promise<void> {
    const pdf = await win.webContents.printToPDF({
      pageSize: { width: PAPER_WIDTH_MM / 25.4, height: heightMm / 25.4 }, // pulgadas
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      printBackground: true
    })
    const dir = join(app.getPath('userData'), 'tickets')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `${ticket.folio}${ticket.reprint ? '-reimpresion' : ''}.pdf`)
    writeFileSync(file, pdf)
    // COMEDOR_PDF_OPEN=0: solo guarda (pruebas automatizadas); por defecto lo abre.
    if (process.env.COMEDOR_PDF_OPEN === '0') return
    const err = await shell.openPath(file)
    if (err) throw new Error(`PDF guardado pero no se pudo abrir: ${err}`)
  }

  private toDriver(win: BrowserWindow, printerName: string, heightMm: number): Promise<void> {
    const job = new Promise<void>((resolve, reject) => {
      win.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: printerName || undefined,
          margins: { marginType: 'none' },
          pageSize: { width: PAPER_WIDTH_MM * 1000, height: heightMm * 1000 } // micras
        },
        (success, failureReason) =>
          success ? resolve() : reject(new Error(failureReason || 'La impresora rechazó el trabajo'))
      )
    })
    return withTimeout(job, PRINT_TIMEOUT_MS, 'La impresora no respondió')
  }
}
