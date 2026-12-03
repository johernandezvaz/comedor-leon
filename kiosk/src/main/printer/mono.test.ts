import { describe, expect, it } from 'vitest'
import { inkRowRange, isInk, toMonochrome } from './mono'

describe('logo 1-bit', () => {
  it('solo el azul es tinta; plata, blanco y transparente no', () => {
    expect(isInk(171, 91, 29, 255)).toBe(true) // azul de las letras (BGRA)
    expect(isInk(200, 200, 200, 255)).toBe(false) // placa plateada
    expect(isInk(255, 255, 255, 255)).toBe(false) // eslogan blanco
    expect(isInk(171, 91, 29, 0)).toBe(false) // transparente
  })
  it('salida en negro o blanco puros (sin grises)', () => {
    const px = new Uint8Array([171, 91, 29, 255, 128, 128, 128, 255, 10, 10, 10, 40])
    const out = toMonochrome(px, 3, 1)
    expect([...out]).toEqual([0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255])
  })
  it('recorta renglones en blanco', () => {
    const W = [255, 255, 255, 255]
    const K = [0, 0, 0, 255]
    const img = new Uint8Array([...W, ...W, ...K, ...W, ...W, ...W])
    expect(inkRowRange(img, 2, 3)).toEqual([1, 2])
  })
})
