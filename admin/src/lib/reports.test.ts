import { describe, expect, it } from 'vitest'
import { monthStartIso } from '../components/RecordFilters'
import { reportFilename } from '../pages/ReportsPage'
import { filenameFromDisposition } from './api'

describe('exportación de reportes', () => {
  it('nombre de archivo Comedor_Reporte_YYYY-MM-DD_a_YYYY-MM-DD.xlsx', () => {
    expect(reportFilename('2026-12-01', '2026-12-03')).toBe('Comedor_Reporte_2026-12-01_a_2026-12-03.xlsx')
  })
  it('lee el nombre que manda el servidor', () => {
    const h = `attachment; filename="Comedor_Reporte_2026-12-01_a_2026-12-03.xlsx"; filename*=UTF-8''Comedor_Reporte_2026-12-01_a_2026-12-03.xlsx`
    expect(filenameFromDisposition(h, 'x.xlsx')).toBe('Comedor_Reporte_2026-12-01_a_2026-12-03.xlsx')
    expect(filenameFromDisposition(`attachment; filename*=UTF-8''Reporte%20%C3%B1.xlsx`, 'x')).toBe('Reporte ñ.xlsx')
    expect(filenameFromDisposition('attachment; filename="a.xlsx"', 'x')).toBe('a.xlsx')
    expect(filenameFromDisposition(null, 'respaldo.xlsx')).toBe('respaldo.xlsx')
  })
  it('rango por defecto: del 1 del mes a hoy', () => {
    expect(monthStartIso('2026-12-03')).toBe('2026-12-01')
  })
})
