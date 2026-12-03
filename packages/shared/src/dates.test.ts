import { describe, expect, it } from 'vitest'
import { addDaysIso, displayToIsoDate, isoToDisplayDate, maskDateInput, plantTodayIso } from './dates'

describe('fechas de calendario', () => {
  it('ISO ↔ DD/MM/YYYY', () => {
    expect(isoToDisplayDate('2026-09-15')).toBe('15/09/2026')
    expect(displayToIsoDate('15/09/2026')).toBe('2026-09-15')
    expect(displayToIsoDate('5/9/2026')).toBe('2026-09-05')
  })
  it('rechaza fechas imposibles', () => {
    for (const bad of ['31/02/2026', '00/01/2026', '15/13/2026', '15-09-2026', '', '29/02/2027']) {
      expect(displayToIsoDate(bad)).toBeNull()
    }
    expect(displayToIsoDate('29/02/2028')).toBe('2028-02-29')
  })
  it('hoy en la planta, no en UTC', () => {
    // 03:00Z del 16 = 21:00 del 15 en Ciudad de México
    expect(plantTodayIso(new Date('2026-09-16T03:00:00Z'))).toBe('2026-09-15')
  })
  it('suma días cruzando mes', () => {
    expect(addDaysIso('2026-09-30', 1)).toBe('2026-10-01')
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('máscara de captura', () => {
    expect(maskDateInput('15')).toBe('15')
    expect(maskDateInput('1509')).toBe('15/09')
    expect(maskDateInput('15092026')).toBe('15/09/2026')
    expect(maskDateInput('15/09/2026x9')).toBe('15/09/2026')
  })
})
