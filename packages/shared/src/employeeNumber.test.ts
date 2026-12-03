import { describe, expect, it } from 'vitest'
import { appendDigit, normalizeEmployeeNumber } from './employeeNumber'

describe('captura de número de empleado', () => {
  it('solo acepta dígitos', () => {
    expect(appendDigit('12', '3')).toBe('123')
    expect(appendDigit('12', 'a')).toBe('12')
    expect(appendDigit('12', 'Enter')).toBe('12')
  })
  it('máximo 8 dígitos', () => expect(appendDigit('12345678', '9')).toBe('12345678'))
  it('normaliza ceros a la izquierda', () => {
    expect(normalizeEmployeeNumber('00123')).toBe('123')
    expect(normalizeEmployeeNumber('0000')).toBe('')
    expect(normalizeEmployeeNumber('12a')).toBe('')
    expect(normalizeEmployeeNumber('123456789')).toBe('')
  })
})
