import { describe, expect, it } from 'vitest'
import type { Ticket } from '../../shared/ipc'
import { buildTicketHtml } from './ticketHtml'

const base: Ticket = {
  record_id: 1, folio: '202609150001', type: 'EMPLOYEE', employee_number: '12345', name: 'Juan Pérez García',
  department: 'Producción', visitor_name: null, authorized_by_name: null, shift_code: 'DESAYUNO',
  shift_label: 'Desayuno', service_date: '2026-09-15', created_at: '2026-09-15T08:15:00-06:00',
  company_title: 'COMEDOR DEMO', footer: '¡Buen provecho!', reprint: false
}

describe('ticket térmico', () => {
  it('empleado: datos, fecha/hora de la planta, turno y folio', () => {
    const html = buildTicketHtml(base, null)
    for (const s of ['COMEDOR DEMO', 'Empleado:', '12345', 'Juan Pérez García', 'Producción', '15/09/2026',
      '08:15 AM', 'DESAYUNO', '202609150001', '¡Buen provecho!']) {
      expect(html).toContain(s)
    }
    expect(html).not.toContain('VISITANTE')
    expect(html).not.toContain('REIMPRESIÓN')
  })
  it('visitante: VISITANTE invertido en lugar del número; nombre o —', () => {
    const html = buildTicketHtml({ ...base, type: 'VISITOR', employee_number: null, name: null, department: null,
      visitor_name: null }, null)
    expect(html).toContain('<span class="inverse">VISITANTE</span>')
    expect(html).not.toContain('Empleado:')
    expect(html).toContain('—')
  })
  it('reimpresión marcada', () => expect(buildTicketHtml({ ...base, reprint: true }, null)).toContain('REIMPRESIÓN'))
  it('escapa HTML', () => {
    expect(buildTicketHtml({ ...base, name: '<b>x</b>' }, null)).not.toContain('<b>x</b>')
  })
  it('sin grises: solo negro y blanco puros', () => {
    const colors = buildTicketHtml(base, null).match(/#[0-9a-f]{3,6}\b/gi) ?? []
    expect(new Set(colors.map((c) => c.toLowerCase()))).toEqual(new Set(['#000000', '#ffffff']))
  })
})
