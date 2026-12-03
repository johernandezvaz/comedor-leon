import { describe, expect, it } from 'vitest'
import { normalizeServerUrl } from './http'

describe('dirección del servidor', () => {
  it('agrega http:// y quita la ruta', () => {
    expect(normalizeServerUrl('192.168.1.10:4563')).toBe('http://192.168.1.10:4563')
    expect(normalizeServerUrl(' http://comedor.local:4563/admin ')).toBe('http://comedor.local:4563')
    expect(normalizeServerUrl('https://comedor.planta.mx')).toBe('https://comedor.planta.mx')
  })
  it('usa el puerto 4563 si solo se captura la IP o el nombre', () => {
    expect(normalizeServerUrl('192.168.1.10')).toBe('http://192.168.1.10:4563')
    expect(normalizeServerUrl('comedor-srv')).toBe('http://comedor-srv:4563')
    expect(normalizeServerUrl('http://192.168.1.10')).toBe('http://192.168.1.10')
  })
  it('rechaza lo inválido', () => {
    expect(() => normalizeServerUrl('')).toThrow('Capture')
    expect(() => normalizeServerUrl('ftp://x')).toThrow('http')
    expect(() => normalizeServerUrl('http://user:pw@x')).toThrow('usuario')
  })
})
