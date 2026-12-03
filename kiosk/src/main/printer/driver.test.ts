import { describe, expect, it } from 'vitest'
import { driverPrintOptions, printFailureMessage, resolvePrinter, type InstalledPrinter } from './driver'

const PRINTERS: InstalledPrinter[] = [
  { name: 'Microsoft Print to PDF', displayName: 'Microsoft Print to PDF', isDefault: false },
  { name: 'EPSON TM-T20III Receipt', displayName: 'EPSON TM-T20III', isDefault: true }
]

describe('elección de impresora', () => {
  it('sin nombre usa la predeterminada de Windows', () => {
    expect(resolvePrinter(PRINTERS, '')).toEqual({
      ok: true, deviceName: undefined, label: 'Predeterminada de Windows (EPSON TM-T20III)'
    })
  })
  it('con nombre exige que esté instalada', () => {
    expect(resolvePrinter(PRINTERS, 'EPSON TM-T20III Receipt')).toMatchObject({ ok: true, deviceName: 'EPSON TM-T20III Receipt' })
    expect(resolvePrinter(PRINTERS, 'Star TSP100')).toEqual({ ok: false, error: 'No se encuentra la impresora "Star TSP100"' })
  })
  it('sin impresoras instaladas', () => {
    expect(resolvePrinter([], '')).toEqual({ ok: false, error: 'No hay impresoras instaladas en Windows' })
  })
})

describe('opciones de impresión por driver', () => {
  it('80 mm, sin márgenes, blanco y negro, silenciosa', () => {
    const o = driverPrintOptions('EPSON', 101.2)
    expect(o).toMatchObject({ silent: true, color: false, copies: 1, scaleFactor: 100, deviceName: 'EPSON' })
    expect(o.margins).toEqual({ marginType: 'none' })
    expect(o.pageSize).toEqual({ width: 80_000, height: 102_000 })
  })
  it('traduce los motivos de falla', () => {
    expect(printFailureMessage('cancelled')).toBe('Impresión cancelada')
    expect(printFailureMessage('Invalid deviceName provided')).toBe('Impresora no válida o desconectada')
    expect(printFailureMessage(undefined)).toBe('La impresora rechazó el trabajo')
  })
})
