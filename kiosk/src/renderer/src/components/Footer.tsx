import type { ShiftInfo } from '../../../shared/ipc'
import { shiftScheduleLine } from '../lib/shifts'

/** Pie marino profundo con los horarios de los turnos (vienen del servidor). */
export function Footer({ shifts }: { shifts: ShiftInfo[] }) {
  const line = shiftScheduleLine(shifts)
  return (
    <footer className="flex min-h-kiosk shrink-0 items-center justify-center bg-primary-deep px-huge py-lg text-kiosk-body text-on-primary-mute">
      {line || '\u00a0'}
    </footer>
  )
}
