import { PAPER_WIDTH_MM } from './ticketHtml'

export interface InstalledPrinter {
  name: string
  displayName: string
  isDefault: boolean
}

export type PrinterChoice = { ok: true; deviceName: string | undefined; label: string } | { ok: false; error: string }


export function resolvePrinter(printers: InstalledPrinter[], configured: string): PrinterChoice {
  if (!configured) {
    const def = printers.find((p) => p.isDefault) ?? printers[0]
    return def
      ? { ok: true, deviceName: undefined, label: `Predeterminada de Windows (${def.displayName})` }
      : { ok: false, error: 'No hay impresoras instaladas en Windows' }
  }
  const found = printers.find((p) => p.name === configured)
  return found
    ? { ok: true, deviceName: found.name, label: found.displayName }
    : { ok: false, error: `No se encuentra la impresora "${configured}"` }
}

export function driverPrintOptions(deviceName: string | undefined, heightMm: number) {
  return {
    silent: true,
    printBackground: true,
    color: false, 
    copies: 1,
    scaleFactor: 100,
    deviceName,
    margins: { marginType: 'none' as const },

    pageSize: { width: PAPER_WIDTH_MM * 1000, height: Math.max(1, Math.ceil(heightMm)) * 1000 }
  }
}

export function printFailureMessage(reason: string | undefined): string {
  const r = (reason ?? '').toLowerCase()
  if (r === 'cancelled') return 'Impresión cancelada'
  if (r.includes('invalid devicename') || r.includes('invalid printer')) return 'Impresora no válida o desconectada'
  if (r === 'failed' || r === '') return 'La impresora rechazó el trabajo'
  return `La impresora rechazó el trabajo (${reason})`
}
