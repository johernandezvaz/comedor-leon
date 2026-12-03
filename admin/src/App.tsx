import logoUrl from '@brand/safe-demo_logo-blc-Photoroom.png'
import { formatDate } from '@comedor/shared'
import { LayoutDashboard } from 'lucide-react'

/**
 * Paso 1: solo comprueba que tokens, fuentes, logo y build hacia FastAPI funcionan.
 * El login y el layout completo llegan en el paso 4.
 */
export function App() {
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-sidebar flex-col bg-primary p-lg text-on-primary">
        <img src={logoUrl} alt="Safe Demo" className="mb-xxl w-full" />
        <nav className="text-body-strong">
          <span className="flex items-center gap-sm rounded-xs bg-primary-deep px-md py-sm">
            <LayoutDashboard size={16} aria-hidden /> Dashboard
          </span>
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex h-topbar items-center border-b border-hairline bg-canvas px-xxl">
          <h1 className="text-heading-lg text-ink">Administración del comedor</h1>
        </header>
        <main className="flex-1 p-xxl">
          <div className="rounded-lg border border-hairline bg-canvas p-xl">
            <p className="text-micro-cap uppercase text-ink-mute">Estado</p>
            <p className="mt-sm text-body-md">
              Esqueleto listo · <span className="font-mono text-mono-data">{formatDate(new Date())}</span>
            </p>
          </div>
        </main>
      </div>
    </div>
  )
}
