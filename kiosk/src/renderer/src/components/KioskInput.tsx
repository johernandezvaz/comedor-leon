interface Props {
  digits: string
  disabled?: boolean
  placeholder?: string
}

export function KioskInput({ digits, disabled = false, placeholder = 'Número de empleado' }: Props) {
  return (
    <div
      role="textbox"
      aria-label="Número de empleado"
      aria-readonly
      aria-disabled={disabled}
      className={`flex h-kiosk-input w-full items-center justify-center rounded-kiosk border-2 px-huge ${
        disabled ? 'border-hairline bg-canvas-soft text-ink-faint' : 'border-action bg-canvas text-primary shadow-focus'
      }`}
    >
      {digits ? (
        <span className="tabular text-kiosk-giant-compact kiosk-full:text-kiosk-giant">{digits}</span>
      ) : (
        <span className="text-kiosk-body text-ink-faint">{placeholder}</span>
      )}
    </div>
  )
}
