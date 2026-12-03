/**
 * HTML del ticket térmico de 80 mm (DESIGN.md › Ticket térmico).
 * Blanco y negro puros (tokens ticket-black / ticket-white), sin grises.
 */
import { colors } from '@comedor/design-tokens/tailwind.preset'
import { formatDate, formatTime } from '@comedor/shared'
import type { Ticket } from '../../shared/ipc'

const INK = colors['ticket-black']
const PAPER = colors['ticket-white']

/** Ancho de papel; el área imprimible de la EV-3005 es ~72 mm (576 puntos). */
export const PAPER_WIDTH_MM = 80
/** Margen lateral: (80 − 72) / 2 de zona no imprimible + 2 mm de diseño. */
const SIDE_MM = 6
/** "4 líneas de avance antes del corte". */
const FEED_MM = 16

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function row(label: string, value: string): string {
  return `<div class="row"><span class="label">${esc(label)}</span><span class="value">${esc(value)}</span></div>`
}

export function buildTicketHtml(t: Ticket, logoDataUrl: string | null): string {
  const isVisitor = t.type === 'VISITOR'
  const who = isVisitor
    ? `<div class="row"><span class="inverse">VISITANTE</span></div>${row('Nombre:', t.visitor_name ?? '—')}`
    : `${row('Empleado:', t.employee_number ?? '')}${row('Nombre:', t.name ?? '')}${row('Depto:', t.department ?? '')}`

  return `<!doctype html>
<html lang="es-MX"><head><meta charset="utf-8"><title>Ticket ${esc(t.folio)}</title>
<style>
  @page { size: ${PAPER_WIDTH_MM}mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: ${PAPER}; color: ${INK}; }
  body { width: ${PAPER_WIDTH_MM}mm; padding: 2mm ${SIDE_MM}mm ${FEED_MM}mm; font-family: Arial, Helvetica, sans-serif;
         font-size: 12pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .logo { display: block; width: 48mm; margin: 0 auto 2mm; image-rendering: pixelated; }
  .title { text-align: center; font-weight: 700; font-size: 14pt; letter-spacing: 0.5pt; }
  .rule { border-top: 1pt solid ${INK}; margin: 2mm 0; }
  .double { border-top: 3pt double ${INK}; margin: 2mm 0; }
  .row { display: flex; justify-content: space-between; gap: 3mm; }
  .label { font-weight: 700; white-space: nowrap; }
  .value { text-align: right; overflow-wrap: anywhere; }
  .mono { font-family: "Courier New", monospace; font-weight: 700; }
  .inverse { background: ${INK}; color: ${PAPER}; font-weight: 700; padding: 0 2mm; }
  .shift { background: ${INK}; color: ${PAPER}; text-align: center; font-weight: 700; font-size: 24pt;
           line-height: 1.2; padding: 1mm 0; letter-spacing: 1pt; }
  .reprint { text-align: center; font-weight: 700; margin-top: 1mm; }
  .footer { text-align: center; font-weight: 700; margin-top: 2mm; }
</style></head>
<body>
  ${logoDataUrl ? `<img class="logo" src="${logoDataUrl}" alt="">` : ''}
  <div class="title">${esc(t.company_title)}</div>
  <div class="rule"></div>
  ${who}
  <div class="rule"></div>
  ${row('Fecha:', formatDate(t.created_at))}
  ${row('Hora:', formatTime(t.created_at))}
  <div class="double"></div>
  <div class="shift">${esc(t.shift_label.toUpperCase())}</div>
  <div class="double"></div>
  <div class="row"><span class="label">Folio:</span><span class="value mono">${esc(t.folio)}</span></div>
  ${t.reprint ? '<div class="reprint">*** REIMPRESIÓN ***</div>' : ''}
  <div class="footer">${esc(t.footer)}</div>
</body></html>`
}

/** Ticket de muestra para "Imprimir ticket de prueba". */
export function sampleTicket(now: Date): Ticket {
  return {
    record_id: 0,
    folio: 'PRUEBA',
    type: 'EMPLOYEE',
    employee_number: '12345',
    name: 'Ticket de prueba',
    department: 'Sistemas',
    visitor_name: null,
    authorized_by_name: null,
    shift_code: 'COMIDA',
    shift_label: 'Prueba',
    service_date: now.toISOString().slice(0, 10),
    created_at: now.toISOString(),
    company_title: 'COMEDOR',
    footer: 'Impresora configurada correctamente',
    reprint: false
  }
}
