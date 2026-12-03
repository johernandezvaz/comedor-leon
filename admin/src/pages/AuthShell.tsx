import logoUrl from '@brand/safe-demo_logo-blc-Photoroom.png'
import type { ReactNode } from 'react'

/** Tarjeta centrada; el logo claro va dentro de una franja marina (DESIGN.md › logo sobre blanco). */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas-steel p-xxl">
      <div className="w-full max-w-modal-sm overflow-hidden rounded-lg border border-hairline bg-canvas shadow-level-1">
        <div className="flex items-center justify-center bg-primary px-xxl py-xl">
          <img src={logoUrl} alt="Safe Demo" className="h-kiosk-bar" />
        </div>
        <div className="p-xxl">
          <h1 className="text-heading-lg text-ink">{title}</h1>
          {subtitle && <p className="mt-xs text-body-md text-ink-mute">{subtitle}</p>}
          <div className="mt-xl">{children}</div>
        </div>
      </div>
    </div>
  )
}
