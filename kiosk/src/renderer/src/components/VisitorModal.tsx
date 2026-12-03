import { Lock, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { RegisterResponse } from '../../../shared/ipc'
import { applyKey, keyFromKeyboard, type KeypadKey } from '../lib/machine'
import { Keypad } from './Keypad'

const PIN_MAX = 6

interface Props {
  lockedSeconds: number
  onSubmit: (pin: string, name: string | null) => Promise<RegisterResponse>
  onResult: (r: RegisterResponse) => void
  onCancel: () => void
}

/**
 * Modal de visitante (franja superior color visitante): clave de administrador enmascarada
 * con keypad + "Nombre / Empresa" opcional con teclado físico.
 */
export function VisitorModal({ lockedSeconds, onSubmit, onResult, onCancel }: Props) {
  const [pin, setPin] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState<{ key: KeypadKey; n: number } | null>(null)
  const [lockLeft, setLockLeft] = useState(lockedSeconds)
  const nameRef = useRef<HTMLInputElement>(null)
  const locked = lockLeft > 0

  useEffect(() => {
    if (!locked) return
    const t = window.setInterval(() => setLockLeft((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(t)
  }, [locked])

  const confirm = async (): Promise<void> => {
    if (busy || locked || pin.length < 4) return
    setBusy(true)
    try {
      onResult(await onSubmit(pin, name.trim() || null))
    } finally {
      setBusy(false)
    }
  }

  const pinKey = (k: KeypadKey): void => setPin((p) => (k === 'back' || k === 'clear' || p.length < PIN_MAX ? applyKey(p, k) : p))

  // Teclado físico: dígitos → clave, salvo cuando se escribe en "Nombre / Empresa".
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
        return
      }
      const k = keyFromKeyboard(e.key)
      if (k === 'enter') {
        e.preventDefault()
        void confirm()
        return
      }
      if (document.activeElement === nameRef.current || !k || k === 'clear') return
      e.preventDefault()
      pinKey(k)
      setFlash((f) => ({ key: k, n: (f?.n ?? 0) + 1 }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-primary/50" role="dialog" aria-modal aria-labelledby="visitor-title">
      <div className="w-full max-w-screen-md overflow-hidden rounded-lg bg-canvas shadow-level-3">
        <div className="h-sm bg-visitor" aria-hidden />
        <div className="flex flex-col gap-xxl p-huge">
          <div className="flex items-center gap-md">
            <UserRound size={40} className="text-visitor" aria-hidden />
            <h2 id="visitor-title" className="text-kiosk-title text-primary">Registro de visitante</h2>
            <span className="ml-auto rounded-sm bg-visitor-tint px-sm py-xs text-micro-cap uppercase text-visitor">Visitante</span>
          </div>

          {locked ? (
            <p className="flex items-center gap-md rounded-lg border border-semantic-error bg-semantic-error-tint p-xl text-kiosk-body text-semantic-error">
              <Lock size={32} aria-hidden />
              Registro de visitantes bloqueado. Intente de nuevo en {lockLeft} s.
            </p>
          ) : null}

          <div className="flex gap-huge">
            <div className="flex flex-1 flex-col gap-xl">
              <label className="flex flex-col gap-sm">
                <span className="text-heading-md text-ink">Clave de administrador</span>
                <div
                  role="textbox"
                  aria-label="Clave de administrador"
                  className="flex h-kiosk-input items-center justify-center rounded-kiosk border-2 border-action bg-canvas text-kiosk-display-compact tracking-widest text-primary"
                >
                  {pin ? '•'.repeat(pin.length) : <span className="text-kiosk-body text-ink-faint">4 a 6 dígitos</span>}
                </div>
              </label>
              <label className="flex flex-col gap-sm">
                <span className="text-heading-md text-ink">Nombre / Empresa (opcional)</span>
                <input
                  ref={nameRef}
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded-sm border border-hairline px-md py-md text-kiosk-body text-ink focus:border-action"
                  autoComplete="off"
                />
              </label>
            </div>
            <Keypad onKey={pinKey} compact disabled={busy || locked} flash={flash} />
          </div>

          <div className="flex justify-end gap-lg">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-kiosk border border-hairline-strong bg-canvas px-huge py-lg text-kiosk-body text-ink"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={busy || locked || pin.length < 4}
              className="rounded-kiosk bg-action px-kiosk py-lg text-kiosk-title text-on-primary hover:bg-action-hover active:bg-action-press disabled:bg-hairline-strong"
            >
              {busy ? 'Validando…' : 'CONFIRMAR'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
