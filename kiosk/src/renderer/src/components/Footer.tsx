import { shiftScheduleLine, type ShiftInfo } from '../lib/shifts'

/** Pie marino profundo con los horarios de los turnos. */
export function Footer({ shifts }: { shifts: ShiftInfo[] }) {
  return (
    <footer className="flex shrink-0 items-center justify-center bg-primary-deep px-huge py-lg text-kiosk-body text-on-primary-mute">
      {shiftScheduleLine(shifts)}
    </footer>
  )
}
