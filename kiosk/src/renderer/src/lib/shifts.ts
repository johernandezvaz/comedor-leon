import { formatShiftTime } from '@comedor/shared'

export type ShiftCode = 'DESAYUNO' | 'COMIDA' | 'CENA'

export interface ShiftInfo {
  code: ShiftCode
  label: string
  start: string // "HH:MM"
  end: string // "HH:MM"
}

/** Defaults de DESIGN/prompt. A partir del paso 3 los horarios llegan del servidor. */
export const DEFAULT_SHIFTS: ShiftInfo[] = [
  { code: 'DESAYUNO', label: 'Desayuno', start: '06:00', end: '11:00' },
  { code: 'COMIDA', label: 'Comida', start: '12:00', end: '15:00' },
  { code: 'CENA', label: 'Cena', start: '19:00', end: '22:30' }
]

/** Clases completas (no interpoladas) para que Tailwind las detecte. */
export const SHIFT_DOT_CLASS: Record<ShiftCode, string> = {
  DESAYUNO: 'bg-shift-desayuno',
  COMIDA: 'bg-shift-comida',
  CENA: 'bg-shift-cena'
}

/** "Desayuno 06:00 AM–11:00 AM · Comida …" para el pie del kiosko. */
export function shiftScheduleLine(shifts: ShiftInfo[]): string {
  return shifts.map((s) => `${s.label} ${formatShiftTime(s.start)}–${formatShiftTime(s.end)}`).join(' · ')
}
