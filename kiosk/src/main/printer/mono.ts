
export function isInk(b: number, g: number, r: number, a: number): boolean {
  if (a < 128) return false
  return b - r >= 60 && b >= 100 && g < b
}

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
