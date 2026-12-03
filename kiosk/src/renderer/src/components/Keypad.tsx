import { Delete } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeypadKey } from '../lib/machine'

const KEYS: KeypadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'clear']

interface Props {
  onKey: (k: KeypadKey) => void
  disabled?: boolean
  /** Tecla física presionada: el keypad la "invierte" igual que al tocarla. */
  flash?: { key: KeypadKey; n: number } | null
  compact?: boolean
}

/** Keypad en pantalla: teclas blancas ≥96px (80px en 1366×768); al presionar se invierten 120ms. */
export function Keypad({ onKey, disabled = false, flash = null, compact = false }: Props) {
  const [pressed, setPressed] = useState<KeypadKey | null>(null)
  const timer = useRef<number>(0)

  const press = (k: KeypadKey): void => {
    setPressed(k)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPressed(null), 120)
  }

  useEffect(() => {
    if (flash) press(flash.key)
  }, [flash])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const size = compact ? 'h-key-compact w-key-compact' : 'h-key-compact w-key-compact kiosk-full:h-key kiosk-full:w-key'

  return (
    <div className="grid grid-cols-3 gap-md" role="group" aria-label="Teclado numérico">
      {KEYS.map((k) => {
        const active = pressed === k
        return (
          <button
            key={k}
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onPointerDown={(e) => {
              e.preventDefault()
              if (disabled) return
              press(k)
              onKey(k)
            }}
            aria-label={k === 'back' ? 'Borrar' : k === 'clear' ? 'Limpiar' : k}
            className={`${size} flex items-center justify-center rounded-xl border border-hairline text-keypad-digit shadow-level-1 transition-colors duration-key disabled:opacity-40 ${
              active ? 'bg-primary text-on-primary' : 'bg-canvas text-primary'
            }`}
          >
            {k === 'back' ? <Delete size={40} aria-hidden /> : k === 'clear' ? 'C' : k}
          </button>
        )
      })}
    </div>
  )
}
