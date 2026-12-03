import type { KeypadKey } from '../lib/machine'
import { ConfirmButton } from './ConfirmButton'
import { Keypad } from './Keypad'
import { KioskInput } from './KioskInput'

interface Props {
  digits: string
  busy: boolean
  closedMessage: string | null
  flash: { key: KeypadKey; n: number } | null
  onKey: (k: KeypadKey) => void
  onConfirm: () => void
}

/** Captura: instrucción + input + CONFIRMAR a la izquierda, keypad a la derecha (debajo en vertical). */
export function CaptureScreen({ digits, busy, closedMessage, flash, onKey, onConfirm }: Props) {
  const closed = closedMessage !== null
  return (
    <main className="flex flex-1 items-center justify-center gap-kiosk p-kiosk portrait:flex-col">
      <div className="flex w-full max-w-screen-md flex-col gap-xxl">
        <p className={`text-kiosk-title ${closed ? 'text-semantic-error' : 'text-primary'}`}>
          {closedMessage ?? 'Ingresa tu número de empleado'}
        </p>
        <KioskInput digits={closed ? '' : digits} disabled={closed} placeholder={closed ? 'Fuera de horario' : undefined} />
        <ConfirmButton onClick={onConfirm} disabled={closed || !digits} busy={busy} />
      </div>
      <Keypad onKey={onKey} disabled={closed || busy} flash={flash} />
    </main>
  )
}
