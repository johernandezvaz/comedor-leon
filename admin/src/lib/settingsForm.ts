import type { Schemas } from './api'
export type Period = 'AM' | 'PM'
export interface TimeParts {
  hour: number // 1–12
  minute: number // 0–59
  period: Period
}

export function toParts(hhmm: string): TimeParts {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return { hour: h % 12 === 0 ? 12 : h % 12, minute: m, period: h >= 12 ? 'PM' : 'AM' }
}

export function fromParts({ hour, minute, period }: TimeParts): string {
  const h = (hour % 12) + (period === 'PM' ? 12 : 0)
  return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function minuteOptions(current: number): number[] {
  const base = Array.from({ length: 12 }, (_, i) => i * 5)
  return base.includes(current) ? base : [...base, current].sort((a, b) => a - b)
}

export interface ShiftDraft {
  code: Schemas['ShiftOut']['code']
  label: string
  start_time: string // HH:MM
  end_time: string
  enabled: boolean
}

export function validateShiftDrafts(shifts: ShiftDraft[]): Partial<Record<ShiftDraft['code'], string>> {
  const errors: Partial<Record<ShiftDraft['code'], string>> = {}
  for (const s of shifts) {
    if (s.start_time >= s.end_time) errors[s.code] = 'La hora de inicio debe ser menor que la de fin.'
  }
  const active = shifts.filter((s) => s.enabled && !errors[s.code]).sort((a, b) => a.start_time.localeCompare(b.start_time))
  for (let i = 1; i < active.length; i++) {
    const prev = active[i - 1]!
    const cur = active[i]!
    if (cur.start_time < prev.end_time) errors[cur.code] = `Se traslapa con ${prev.label}.`
  }
  if (!shifts.some((s) => s.enabled)) {
    const first = shifts[0]
    if (first) errors[first.code] = 'Debe quedar al menos un turno habilitado.'
  }
  return errors
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function temporaryPassword(length = 10, random: (n: number) => Uint32Array = randomWords): string {
  const words = random(length)
  return Array.from(words, (w) => ALPHABET[w % ALPHABET.length]).join('')
}

function randomWords(n: number): Uint32Array {
  return crypto.getRandomValues(new Uint32Array(n))
}

export const PIN_RE = /^\d{4,6}$/
