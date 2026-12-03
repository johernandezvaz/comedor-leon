import { describe, expect, it } from 'vitest'
import { fromParts, minuteOptions, temporaryPassword, toParts, validateShiftDrafts, type ShiftDraft } from './settingsForm'

describe('horas de turno en 12 h', () => {
  it('convierte de 24 h a hh:mm AM/PM y de regreso', () => {
    expect(toParts('00:00')).toEqual({ hour: 12, minute: 0, period: 'AM' })
    expect(toParts('12:30:00')).toEqual({ hour: 12, minute: 30, period: 'PM' })
    expect(toParts('22:05')).toEqual({ hour: 10, minute: 5, period: 'PM' })
    for (const t of ['00:00', '06:00', '11:55', '12:00', '13:05', '23:59']) expect(fromParts(toParts(t))).toBe(t)
  })
  it('ofrece minutos de 5 en 5 y conserva el actual', () => {
    expect(minuteOptions(30)).toHaveLength(12)
    expect(minuteOptions(7)).toContain(7)
  })
})

describe('validación de turnos', () => {
  const base: ShiftDraft[] = [
    { code: 'DESAYUNO', label: 'Desayuno', start_time: '06:00', end_time: '11:00', enabled: true },
    { code: 'COMIDA', label: 'Comida', start_time: '12:00', end_time: '15:00', enabled: true },
    { code: 'CENA', label: 'Cena', start_time: '19:00', end_time: '22:30', enabled: true }
  ]
  it('acepta horarios válidos', () => expect(validateShiftDrafts(base)).toEqual({}))
  it('detecta inicio después del fin y traslapes', () => {
    expect(validateShiftDrafts([{ ...base[0]!, end_time: '05:00' }, base[1]!, base[2]!]).DESAYUNO).toMatch(/menor/)
    expect(validateShiftDrafts([{ ...base[0]!, end_time: '12:30' }, base[1]!, base[2]!]).COMIDA).toBe('Se traslapa con Desayuno.')
  })
  it('ignora traslapes de turnos deshabilitados y exige uno activo', () => {
    expect(validateShiftDrafts([{ ...base[0]!, end_time: '12:30', enabled: false }, base[1]!, base[2]!])).toEqual({})
    expect(Object.values(validateShiftDrafts(base.map((s) => ({ ...s, enabled: false }))))).toEqual([
      'Debe quedar al menos un turno habilitado.'
    ])
  })
})

describe('contraseña temporal', () => {
  it('usa solo caracteres sin ambigüedad', () => {
    const pw = temporaryPassword(10, (n) => Uint32Array.from({ length: n }, (_, i) => i * 7))
    expect(pw).toHaveLength(10)
    expect(pw).not.toMatch(/[01lIoO]/)
  })
})
