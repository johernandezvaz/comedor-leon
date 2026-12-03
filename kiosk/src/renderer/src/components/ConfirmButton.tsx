interface Props {
  onClick: () => void
  disabled?: boolean
  busy?: boolean
  label?: string
}

/** button-kiosk-confirm: azul acción, ancho completo del input. */
export function ConfirmButton({ onClick, disabled = false, busy = false, label = 'CONFIRMAR' }: Props) {
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={disabled || busy}
      onPointerDown={(e) => {
        e.preventDefault()
        if (!disabled && !busy) onClick()
      }}
      className="flex w-full items-center justify-center gap-md rounded-kiosk bg-action px-kiosk py-confirm-y text-kiosk-title text-on-primary hover:bg-action-hover active:bg-action-press disabled:bg-hairline-strong"
    >
      {busy ? 'Registrando…' : label}
      {!busy ? <span className="text-kiosk-body text-on-primary-mute">(Enter)</span> : null}
    </button>
  )
}
