import { describe, expect, it } from 'vitest'
import { connectionIndicator, printerIndicator } from './indicators'
import { DEFAULT_SHIFTS, shiftScheduleLine } from './shifts'

describe('indicadores de la barra superior', () => {
  it('conexión: cada estado tiene tono y texto', () => {
    expect(connectionIndicator('online')).toEqual({ tone: 'success', label: 'Conectado' })
    expect(connectionIndicator('offline')).toEqual({ tone: 'error', label: 'Sin conexión' })
    expect(connectionIndicator('connecting').tone).toBe('warning')
    expect(connectionIndicator('unconfigured').tone).toBe('idle')
  })
  it('impresora: lista en verde, sin respuesta en ámbar', () => {
    expect(printerIndicator('ready').tone).toBe('success')
    expect(printerIndicator('error').tone).toBe('warning')
  })
})

describe('pie del kiosko', () => {
  it('lista los horarios en hh:mm AM/PM', () => {
    expect(shiftScheduleLine(DEFAULT_SHIFTS)).toBe(
      'Desayuno 06:00 AM–11:00 AM · Comida 12:00 PM–03:00 PM · Cena 07:00 PM–10:30 PM'
    )
  })
})
