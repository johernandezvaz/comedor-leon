import { nativeImage } from 'electron'
import logoPath from '../../../../public/safe-demo_logo-blc-Photoroom.png?asset'
import { inkRowRange, toMonochrome } from './mono'

/** 48 mm a 203 dpi ≈ 384 puntos. */
const LOGO_DOTS = 384

let cached: string | null = null

/** Logo monocromo (data URL PNG) para el ticket. Se calcula una vez. */
export function ticketLogoDataUrl(): string | null {
  if (cached !== null) return cached
  const src = nativeImage.createFromPath(logoPath)
  if (src.isEmpty()) return null
  const img = src.resize({ width: LOGO_DOTS, quality: 'best' })
  const { width, height } = img.getSize()
  const mono = toMonochrome(new Uint8Array(img.toBitmap()), width, height)
  const [top, bottom] = inkRowRange(mono, width, height)
  const cropped = mono.slice(top * width * 4, bottom * width * 4)
  cached = nativeImage.createFromBitmap(Buffer.from(cropped), { width, height: bottom - top }).toDataURL()
  return cached
}
