import type { ReactNode } from 'react'
import { TONE_DOT_CLASS, type Indicator } from '../lib/indicators'

/** Punto de 10px + texto (DESIGN.md › Indicador de impresora). */
export function StatusDot({ indicator, icon, title }: { indicator: Indicator; icon: ReactNode; title?: string }) {
  return (
    <span className="flex items-center gap-sm text-caption text-on-primary-mute" role="status" title={title}>
      {icon}
      <span className={`h-printer-dot w-printer-dot rounded-pill ${TONE_DOT_CLASS[indicator.tone]}`} aria-hidden />
      <span>{indicator.label}</span>
    </span>
  )
}
