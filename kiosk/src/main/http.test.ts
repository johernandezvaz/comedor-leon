import { describe, expect, it } from 'vitest'
import { normalizeServerUrl } from './http'

describe('dirección del servidor', () => {
  it('agrega http:// y quita la ruta', () => {
    expect(normalizeServerUrl('192.168.1.10:8080')).toBe('http://192.168.1.10:8080')
    expect(normalizeServerUrl(' http://comedor.local:8080/admin ')).toBe('http://comedor.local:8080')
    expect(normalizeServerUrl('https://comedor.planta.mx')).toBe('https://comedor.planta.mx')
  })
  it('rechaza lo inválido', () => {
    expect(() => normalizeServerUrl('')).toThrow('Capture')
    expect(() => normalizeServerUrl('ftp://x')).toThrow('http')
    expect(() => normalizeServerUrl('http://user:pw@x')).toThrow('usuario')
  })
})
