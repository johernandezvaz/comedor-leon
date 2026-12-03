import type { PrintOutcome, Ticket } from '../../shared/ipc'

export interface EscposTransport {
  send(printerName: string, bytes: Uint8Array): Promise<void>
}

export async function printEscpos(_ticket: Ticket, _printerName: string): Promise<PrintOutcome> {
  return { ok: false, error: 'El modo ESC/POS no está implementado; use el modo driver.' }
}
