import { describe, expect, it } from 'vitest'
import { connectionIndicator, printerIndicator } from './indicators'
import { closedMessage, shiftScheduleLine } from './shifts'

const shifts = [
  { code: 'DESAYUNO', label: 'Desayuno', start_time: '06:00:00', end_time: '11:00:00', enabled: true },
  { code: 'COMIDA', label: 'Comida', start_time: '12:00:00', end_time: '15:00:00', enabled: true },
  { code: 'CENA', label: 'Cena', start_time: '19:00:00', end_time: '22:30:00', enabled: true }
] as const

describe('turnos en el kiosko', () => {
  it('pie con horarios en hh:mm AM/PM', () => {
    expect(shiftScheduleLine([...shifts])).toBe(
      'Desayuno 06:00 AM–11:00 AM · Comida 12:00 PM–03:00 PM · Cena 07:00 PM–10:30 PM'
    )
  })
  it('omite turnos deshabilitados', () => {
    expect(shiftScheduleLine([{ ...shifts[0], enabled: false }, shifts[1]])).toBe('Comida 12:00 PM–03:00 PM')
  })
  it('mensaje de comedor cerrado', () => {
    expect(closedMessage(shifts[2])).toBe('Comedor cerrado — próximo turno: CENA 07:00 PM')
    expect(closedMessage(null)).toBe('Comedor cerrado')
  })
})

describe('indicadores', () => {
  it('conexión y impresora con texto, no solo color', () => {
    expect(connectionIndicator('online')).toEqual({ tone: 'success', label: 'Conectado' })
    expect(connectionIndicator('unauthorized').tone).toBe('error')
    expect(printerIndicator({ state: 'error', detail: 'x' })).toEqual({ tone: 'warning', label: 'Impresora sin respuesta' })
  })
})
