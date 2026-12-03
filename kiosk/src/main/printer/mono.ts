/**
 * Conversión del logo a 1 bit para la térmica (sin grises: la térmica directa los vuelve ruido).
 *
 * El PNG de public/ es una placa metálica con letras azules y un eslogan blanco. Un umbral por
 * luminosidad convertiría la placa en un bloque negro; en cambio se toma como "tinta" solo lo
 * azul: el canal B domina claramente sobre R. Así quedan "Safe Demo" y la curva inferior.
 */

/** Píxel BGRA → ¿es tinta? Exportado para pruebas. */
export function isInk(b: number, g: number, r: number, a: number): boolean {
  if (a < 128) return false
  return b - r >= 60 && b >= 100 && g < b
}

/** Devuelve un bitmap BGRA nuevo, solo con negro puro (tinta) y blanco puro (resto). */
export function toMonochrome(bgra: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height * 4; i += 4) {
    const ink = isInk(bgra[i] ?? 0, bgra[i + 1] ?? 0, bgra[i + 2] ?? 0, bgra[i + 3] ?? 0)
    const v = ink ? 0 : 255
    out[i] = v
    out[i + 1] = v
    out[i + 2] = v
    out[i + 3] = 255
  }
  return out
}

/** Recorta renglones totalmente blancos arriba y abajo (ahorra papel). Devuelve [inicio, fin) en filas. */
export function inkRowRange(mono: Uint8Array, width: number, height: number): [number, number] {
  const rowHasInk = (y: number): boolean => {
    for (let x = 0; x < width; x++) if (mono[(y * width + x) * 4] === 0) return true
    return false
  }
  let top = 0
  while (top < height && !rowHasInk(top)) top++
  let bottom = height
  while (bottom > top && !rowHasInk(bottom - 1)) bottom--
  return top < bottom ? [top, bottom] : [0, height]
}
