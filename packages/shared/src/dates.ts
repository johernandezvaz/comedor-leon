/**
 * Fechas de calendario (sin hora) para filtros y fechas de servicio.
 * La API usa ISO "YYYY-MM-DD"; la UI muestra y captura "DD/MM/YYYY".
 */
import { formatDate, PLANT_TIME_ZONE } from './format'

/** "2026-09-15" → "15/09/2026" (sin conversión de zona: ya es fecha de calendario). */
export function isoToDisplayDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

/** "15/09/2026" (también "5/9/2026") → "2026-09-15"; null si no es una fecha válida. */
export function displayToIsoDate(text: string): string | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text)
  if (!m) return null
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (day > daysInMonth) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Fecha de hoy en la planta, ISO. */
export function plantTodayIso(now: Date = new Date(), timeZone = PLANT_TIME_ZONE): string {
  return displayToIsoDate(formatDate(now, timeZone)) ?? ''
}

/** Suma días a una fecha ISO. */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) + days))
  return date.toISOString().slice(0, 10)
}

/**
 * Máscara mientras se escribe: deja solo dígitos e inserta las diagonales.
 * "15092026" → "15/09/2026".
 */
export function maskDateInput(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}
