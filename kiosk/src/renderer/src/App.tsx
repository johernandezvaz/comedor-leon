import { Loader2, Settings, ShieldX, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useReducer, useState } from 'react'
import type { KioskSnapshot, RegisterResponse } from '../../shared/ipc'
import { CaptureScreen } from './components/CaptureScreen'
import { Footer } from './components/Footer'
import { FullPanel } from './components/FullPanel'
import { SetupModal } from './components/SetupModal'
import { StatusPanel } from './components/StatusPanel'
import { TopBar } from './components/TopBar'
import { VisitorModal } from './components/VisitorModal'
import { initialUi, keyFromKeyboard, reducer, screenFor, type KeypadKey } from './lib/machine'
import { closedMessage } from './lib/shifts'
import { useNow } from './lib/useNow'

export function App() {
  const [snap, setSnap] = useState<KioskSnapshot | null>(null)
  const [ui, dispatch] = useReducer(reducer, initialUi)
  const [setupOpen, setSetupOpen] = useState(false)
  const [flash, setFlash] = useState<{ key: KeypadKey; n: number } | null>(null)
  const now = useNow(snap?.serverOffsetMs ?? 0)

  useEffect(() => {
    void window.api.getSnapshot().then(setSnap)
    return window.api.onSnapshot(setSnap)
  }, [])
  useEffect(() => window.api.onOpenSetup(() => setSetupOpen(true)), [])
  // Respaldo del atajo: main lo intercepta con before-input-event (y entonces no llega aquí),
  // pero hay eventos que no pasan por ese hook. Abrir el modal no da acceso: pide credenciales ADMIN.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSetupOpen(true)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const screen = screenFor(snap)
  const state = snap?.state ?? null

  // Si se pierde la conexión o cierra el turno a mitad de una captura, se limpia.
  useEffect(() => {
    if (screen !== 'ready' && screen !== 'closed' && (ui.phase === 'capture' || ui.phase === 'visitor') && ui.digits) {
      dispatch({ type: 'reset' })
    }
  }, [screen, ui.phase, ui.digits])

  const submit = useCallback(async () => {
    if (ui.phase !== 'capture' || !ui.digits || screen !== 'ready') return
    dispatch({ type: 'submit' })
    const response = await window.api.register(ui.digits)
    dispatch({ type: 'result', response })
  }, [ui.phase, ui.digits, screen])

  const onKey = useCallback((k: KeypadKey) => dispatch({ type: 'key', key: k }), [])
  const dismiss = useCallback(() => dispatch({ type: 'dismissPanel' }), [])

  // Teclado físico / lector: el "input" siempre tiene el foco.
  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      if (setupOpen || ui.phase === 'visitor' || e.ctrlKey || e.altKey || e.metaKey) return
      if (ui.phase === 'panel') {
        e.preventDefault()
        dismiss()
        return
      }
      if (ui.phase !== 'capture' || screen !== 'ready') return
      const k = keyFromKeyboard(e.key)
      if (!k) return
      e.preventDefault()
      if (k === 'enter') {
        void submit()
        return
      }
      onKey(k)
      setFlash((f) => ({ key: k, n: (f?.n ?? 0) + 1 }))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setupOpen, ui.phase, screen, submit, onKey, dismiss])

  let body
  if (ui.phase === 'panel' && ui.panel) {
    body = <StatusPanel panel={ui.panel} onDone={dismiss} />
  } else if (screen === 'unconfigured') {
    body = (
      <FullPanel tone="neutral" icon={Settings} message="Kiosko sin configurar"
        detail="Un administrador debe presionar Ctrl+Shift+A para configurarlo." />
    )
  } else if (screen === 'connecting') {
    body = <FullPanel tone="neutral" icon={Loader2} message="Conectando con el servidor…" />
  } else if (screen === 'offline') {
    body = (
      <FullPanel tone="warning" icon={WifiOff} message="Sin conexión con el servidor" detail="Avise al encargado"
        hint="Reintentando automáticamente…" />
    )
  } else if (screen === 'unauthorized') {
    body = (
      <FullPanel tone="error" icon={ShieldX} message="Tablet no autorizada" detail="Avise al encargado"
        hint="El token de esta tablet fue revocado o no es válido." />
    )
  } else {
    body = (
      <>
        <CaptureScreen
          digits={ui.digits}
          busy={ui.phase === 'submitting'}
          closedMessage={screen === 'closed' ? closedMessage(state?.next_shift ?? null) : null}
          flash={flash}
          onKey={onKey}
          onConfirm={() => void submit()}
        />
        <Footer shifts={state?.shifts ?? []} />
      </>
    )
  }

  return (
    <div className="flex h-full flex-col bg-canvas-steel">
      <TopBar
        title={state?.company_title ?? 'Comedor'}
        now={now}
        activeShift={state?.active_shift ?? null}
        connection={snap?.connection ?? 'connecting'}
        printer={snap?.printer ?? { state: 'unknown', detail: null }}
      />
      {body}
      {ui.phase === 'visitor' ? (
        <VisitorModal
          lockedSeconds={state?.visitor_locked_seconds ?? 0}
          onSubmit={(pin, name): Promise<RegisterResponse> => window.api.registerVisitor(pin, name)}
          onResult={(response) => dispatch({ type: 'visitorResult', response })}
          onCancel={() => dispatch({ type: 'closeVisitor' })}
        />
      ) : null}
      {setupOpen ? <SetupModal onClose={() => setSetupOpen(false)} /> : null}
    </div>
  )
}
