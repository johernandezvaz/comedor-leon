/**
 * Modo ESC/POS RAW — STUB documentado (no implementado en esta versión).
 *
 * Ventaja sobre el modo driver: corte automático (GS V 0) y texto invertido nativo (GS B 1).
 * Por qué no es trivial en Windows: Node no puede abrir la cola de impresión en modo RAW sin
 * un módulo nativo. Caminos posibles, sin agregar dependencias de red:
 *   1. PowerShell + Add-Type con P/Invoke a winspool.drv (OpenPrinter / StartDocPrinter con
 *      datatype "RAW" / WritePrinter). Se ejecuta con child_process y se le pasan los bytes en base64.
 *   2. Compartir la impresora y `copy /b ticket.bin \\localhost\EV3005`.
 *   3. Módulo nativo (p. ej. un addon N-API) reconstruido con @electron/rebuild.
 * Para el logo habría que mandar el bitmap 1-bit con GS v 0 (ya existe toMonochrome en mono.ts).
 */
import type { PrintOutcome, Ticket } from '../../shared/ipc'

export interface EscposTransport {
  send(printerName: string, bytes: Uint8Array): Promise<void>
}

export async function printEscpos(_ticket: Ticket, _printerName: string): Promise<PrintOutcome> {
  return { ok: false, error: 'El modo ESC/POS no está implementado; use el modo driver.' }
}
