/**
 * Formatos de la UI (español de México): fechas DD/MM/YYYY y hora hh:mm AM/PM.
 * Siempre en la zona del servidor (America/Mexico_City), no la del equipo.
 */
export const PLANT_TIME_ZONE = 'America/Mexico_City'

type Parts = { year: string; month: string; day: string; hour: string; minute: string; second: string; dayPeriod: 'AM' | 'PM' }

function parts(date: Date, timeZone: string): Parts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  })
  const out: Record<string, string> = {}
  for (const p of fmt.formatToParts(date)) out[p.type] = p.value
  return {
    year: out.year ?? '',
    month: out.month ?? '',
    day: out.day ?? '',
    hour: out.hour ?? '',
    minute: out.minute ?? '',
    second: out.second ?? '',
    dayPeriod: (out.dayPeriod ?? 'AM').toUpperCase().startsWith('P') ? 'PM' : 'AM'
  }
}

function toDate(value: Date | string | number): Date {
  return value instanceof Date ? value : new Date(value)
}

/** 15/09/2026 */
export function formatDate(value: Date | string | number, timeZone = PLANT_TIME_ZONE): string {
  const p = parts(toDate(value), timeZone)
  return `${p.day}/${p.month}/${p.year}`
}

/** 08:15 AM */
export function formatTime(value: Date | string | number, timeZone = PLANT_TIME_ZONE): string {
  const p = parts(toDate(value), timeZone)
  return `${p.hour}:${p.minute} ${p.dayPeriod}`
}

/** 08:15:07 AM — reloj del kiosko. */
export function formatClock(value: Date | string | number, timeZone = PLANT_TIME_ZONE): string {
  const p = parts(toDate(value), timeZone)
  return `${p.hour}:${p.minute}:${p.second} ${p.dayPeriod}`
}

/** 15/09/2026 08:15 AM */
export function formatDateTime(value: Date | string | number, timeZone = PLANT_TIME_ZONE): string {
  return `${formatDate(value, timeZone)} ${formatTime(value, timeZone)}`
}

/** "06:00" o "06:00:00" (hora de turno, sin zona) → "06:00 AM" */
export function formatShiftTime(hhmm: string): string {
  const [hStr = '0', mStr = '00'] = hhmm.split(':')
  const h = Number(hStr)
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, '0')}:${mStr.padStart(2, '0')} ${period}`
}

/** 1284 → "1,284" (es-MX usa coma de miles). */
export function formatInt(n: number): string {
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(n)
}
