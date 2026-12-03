import { formatShiftTime } from '@comedor/shared'
import type { ShiftInfo } from '../../../shared/ipc'

export type ShiftCode = ShiftInfo['code']

/** Clases completas (no interpoladas) para que Tailwind las detecte. */
export const SHIFT_DOT_CLASS: Record<ShiftCode, string> = {
  DESAYUNO: 'bg-shift-desayuno',
  COMIDA: 'bg-shift-comida',
  CENA: 'bg-shift-cena'
}

/** "Desayuno 06:00 AM–11:00 AM · Comida …" para el pie del kiosko. */
export function shiftScheduleLine(shifts: ShiftInfo[]): string {
  return shifts
    .filter((s) => s.enabled)
    .map((s) => `${s.label} ${formatShiftTime(s.start_time)}–${formatShiftTime(s.end_time)}`)
    .join(' · ')
}

/** "Comedor cerrado — próximo turno: CENA 07:00 PM" */
export function closedMessage(next: ShiftInfo | null): string {
  return next ? `Comedor cerrado — próximo turno: ${next.code} ${formatShiftTime(next.start_time)}` : 'Comedor cerrado'
}
