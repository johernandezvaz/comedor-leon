/** Captura de fecha DD/MM/AAAA (los <input type="date"> muestran el formato del navegador). */
import { displayToIsoDate, isoToDisplayDate, maskDateInput } from '@comedor/shared'
import { useEffect, useId, useState } from 'react'
import { FieldShell, inputClass } from './ui'

interface Props {
  label: string
  /** ISO YYYY-MM-DD */
  value: string
  onChange(iso: string): void
  error?: string | null
  className?: string
}

export function DateField({ label, value, onChange, error, className }: Props) {
  const id = useId()
  const [text, setText] = useState(isoToDisplayDate(value))
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    // Sincroniza si el valor cambia desde fuera (p. ej. "Hoy").
    if (displayToIsoDate(text) !== value) setText(isoToDisplayDate(value))
  }, [value])

  const commit = (raw: string) => {
    const iso = displayToIsoDate(raw)
    setInvalid(raw.length > 0 && iso === null)
    if (iso && iso !== value) onChange(iso)
  }

  const msg = error ?? (invalid ? 'Fecha no válida (DD/MM/AAAA).' : null)
  return (
    <FieldShell label={label} htmlFor={id} error={msg} className={className}>
      <input
        id={id}
        inputMode="numeric"
        placeholder="DD/MM/AAAA"
        value={text}
        maxLength={10}
        aria-invalid={msg ? true : undefined}
        className={`${inputClass(msg)} font-mono text-mono-data`}
        onChange={(e) => {
          const masked = maskDateInput(e.target.value)
          setText(masked)
          if (masked.length === 10) commit(masked)
          else setInvalid(false)
        }}
        onBlur={() => commit(text)}
      />
    </FieldShell>
  )
}
