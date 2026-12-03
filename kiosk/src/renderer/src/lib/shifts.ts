import { formatShiftTime } from '@comedor/shared'
import type { ShiftInfo } from '../../../shared/ipc'

export type ShiftCode = ShiftInfo['code']

export const SHIFT_DOT_CLASS: Record<ShiftCode, string> = {
  DESAYUNO: 'bg-shift-desayuno',
  COMIDA: 'bg-shift-comida',
  CENA: 'bg-shift-cena'
}

export function shiftScheduleLine(shifts: ShiftInfo[]): string {
  return shifts
    .filter((s) => s.enabled)
    .map((s) => `${s.label} ${formatShiftTime(s.start_time)}–${formatShiftTime(s.end_time)}`)
    .join(' · ')
}

export function closedMessage(next: ShiftInfo | null): string {
  return next ? `Comedor cerrado — próximo turno: ${next.code} ${formatShiftTime(next.start_time)}` : 'Comedor cerrado'
}
