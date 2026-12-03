import { describe, expect, it } from 'vitest'
import { formatClock, formatDate, formatDateTime, formatInt, formatShiftTime, formatTime } from './format'

describe('formatos es-MX en zona de la planta', () => {
  // 2026-09-15 14:15:07Z = 08:15:07 en America/Mexico_City (UTC-6, sin horario de verano)
  const d = new Date('2026-09-15T14:15:07Z')

  it('fecha DD/MM/YYYY', () => expect(formatDate(d)).toBe('15/09/2026'))
  it('hora hh:mm AM/PM', () => expect(formatTime(d)).toBe('08:15 AM'))
  it('reloj con segundos', () => expect(formatClock(d)).toBe('08:15:07 AM'))
  it('fecha y hora', () => expect(formatDateTime(d)).toBe('15/09/2026 08:15 AM'))
  it('mediodía y medianoche', () => {
    expect(formatTime(new Date('2026-09-15T18:00:00Z'))).toBe('12:00 PM')
    expect(formatTime(new Date('2026-09-16T06:00:00Z'))).toBe('12:00 AM')
  })
  it('usa la zona de la planta y no la del equipo', () => {
    // 03:30Z del 16 → 21:30 del 15 en CDMX
    expect(formatDate(new Date('2026-09-16T03:30:00Z'))).toBe('15/09/2026')
  })
  it('hora de turno', () => {
    expect(formatShiftTime('06:00')).toBe('06:00 AM')
    expect(formatShiftTime('12:00:00')).toBe('12:00 PM')
    expect(formatShiftTime('22:30')).toBe('10:30 PM')
    expect(formatShiftTime('00:15')).toBe('12:15 AM')
  })
  it('miles con coma', () => expect(formatInt(1284)).toBe('1,284'))
})
