import { SHIFT_LABEL, SHIFT_TEXT_CLASS, type ShiftCode } from '../lib/labels'
import { Dot } from './ui'

const BADGE = 'inline-flex items-center rounded-sm px-sm py-xs text-micro-cap uppercase'

export function ShiftBadge({ code }: { code: ShiftCode }) {
  return <span className={`${BADGE} bg-action-tint ${SHIFT_TEXT_CLASS[code]}`}>{SHIFT_LABEL[code]}</span>
}

export function VisitorBadge() {
  return <span className={`${BADGE} bg-visitor-tint text-visitor`}>Visitante</span>
}

export function EmployeeStatus({ status }: { status: 'ACTIVE' | 'INACTIVE' }) {
  return status === 'ACTIVE' ? (
    <span className="inline-flex items-center gap-sm text-semantic-success">
      <Dot className="bg-semantic-success" /> Activo
    </span>
  ) : (
    <span className="inline-flex items-center gap-sm text-ink-faint">
      <Dot className="bg-ink-faint" /> Inactivo
    </span>
  )
}
