import type { LucideIcon } from 'lucide-react'

const BG = {
  warning: 'bg-semantic-warning text-on-primary',
  error: 'bg-semantic-error text-on-primary',
  neutral: 'bg-canvas-steel text-primary'
} as const

/** Estado persistente que ocupa el área central (sin conexión, no autorizado, sin configurar…). */
export function FullPanel({
  tone,
  icon: Icon,
  message,
  detail,
  hint
}: {
  tone: keyof typeof BG
  icon: LucideIcon
  message: string
  detail?: string
  hint?: string
}) {
  return (
    <section
      role="status"
      className={`flex flex-1 flex-col items-center justify-center gap-xxl p-kiosk text-center ${BG[tone]}`}
    >
      <Icon className="h-status-icon w-status-icon" strokeWidth={1.5} aria-hidden />
      <h1 className="text-kiosk-display-compact kiosk-full:text-kiosk-display">{message}</h1>
      {detail ? <p className="text-kiosk-title">{detail}</p> : null}
      {hint ? <p className="text-kiosk-body opacity-80">{hint}</p> : null}
    </section>
  )
}
