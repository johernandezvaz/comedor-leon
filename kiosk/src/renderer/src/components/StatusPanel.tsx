import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { useEffect } from 'react'
import type { Panel, PanelTone } from '../lib/machine'

const BG: Record<PanelTone, string> = {
  success: 'bg-semantic-success',
  error: 'bg-semantic-error',
  warning: 'bg-semantic-warning'
}

/** Panel de estado a pantalla completa: icono 160px + mensaje + detalle + barra que se vacía. */
export function StatusPanel({ panel, onDone }: { panel: Panel; onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, panel.durationMs)
    return () => window.clearTimeout(t)
  }, [panel, onDone])

  const Icon = panel.tone === 'success' ? CheckCircle2 : panel.tone === 'warning' ? AlertTriangle : XCircle

  return (
    <section
      role="alert"
      onPointerDown={onDone}
      className={`relative flex flex-1 flex-col items-center justify-center gap-xxl rounded-xs p-kiosk text-center text-on-primary ${BG[panel.tone]}`}
    >
      <Icon className="h-status-icon w-status-icon" strokeWidth={1.5} aria-hidden />
      <h1 className="text-kiosk-display-compact kiosk-full:text-kiosk-display">{panel.message}</h1>
      {panel.detail ? <p className="text-kiosk-title">{panel.detail}</p> : null}
      {panel.note ? (
        <p className="flex items-center gap-md rounded-lg border-2 border-on-primary px-xxl py-md text-kiosk-title">
          <AlertTriangle size={40} aria-hidden />
          {panel.note}
        </p>
      ) : null}
      <div className="absolute inset-x-0 bottom-0 h-progress bg-primary-deep/30" aria-hidden>
        <div
          key={`${panel.message}-${panel.durationMs}`}
          className="h-full origin-left animate-drain bg-on-primary"
          style={{ animationDuration: `${panel.durationMs}ms` }}
        />
      </div>
    </section>
  )
}
