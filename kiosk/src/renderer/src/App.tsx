import { useEffect, useState } from 'react'
import { Footer } from './components/Footer'
import { TopBar } from './components/TopBar'
import { DEFAULT_SHIFTS } from './lib/shifts'
import { useNow } from './lib/useNow'

/**
 * Paso 1: kiosko vacío con barra superior y pie.
 * La captura, el keypad, el panel de estado y la configuración llegan en el paso 3.
 */
export function App() {
  const now = useNow()
  const [setupRequested, setSetupRequested] = useState(false)

  useEffect(() => window.api.onOpenSetup(() => setSetupRequested(true)), [])

  return (
    <div className="flex h-full flex-col bg-canvas-steel">
      <TopBar title="Comedor" now={now} activeShift={null} connection="unconfigured" printer="unknown" />

      <main className="flex flex-1 flex-col items-center justify-center gap-lg p-kiosk text-center">
        <p className="text-kiosk-title text-primary">Kiosko sin configurar</p>
        <p className="text-kiosk-body text-ink-mute">
          {setupRequested
            ? 'La configuración protegida estará disponible en el siguiente paso.'
            : 'Un administrador debe presionar Ctrl+Shift+A para configurarlo.'}
        </p>
      </main>

      <Footer shifts={DEFAULT_SHIFTS} />
    </div>
  )
}
