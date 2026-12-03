import logoUrl from '@brand/safe-demo_logo-blc-Photoroom.png'
import { formatClock } from '@comedor/shared'
import { Printer, Wifi, WifiOff } from 'lucide-react'
import type { ConnectionState, PrinterStatus, ShiftInfo } from '../../../shared/ipc'
import { connectionIndicator, printerIndicator } from '../lib/indicators'
import { SHIFT_DOT_CLASS } from '../lib/shifts'
import { StatusDot } from './StatusDot'

interface Props {
  title: string
  now: Date
  activeShift: ShiftInfo | null
  connection: ConnectionState
  printer: PrinterStatus
}

/** Barra marina de 96px: logo + título · indicadores · turno activo + reloj. */
export function TopBar({ title, now, activeShift, connection, printer }: Props) {
  return (
    <header className="flex h-kiosk-bar shrink-0 items-center gap-xxl bg-primary px-huge text-on-primary">
      {/* El PNG ya es la versión para fondo oscuro: se usa tal cual sobre marino. */}
      <img src={logoUrl} alt="Safe Demo" className="h-full py-md" draggable={false} />
      <span className="text-display-md uppercase">{title}</span>

      <div className="ml-auto flex items-center gap-xxl">
        <div className="flex flex-col gap-xs">
          <StatusDot
            indicator={connectionIndicator(connection)}
            icon={connection === 'online' ? <Wifi size={16} aria-hidden /> : <WifiOff size={16} aria-hidden />}
          />
          <StatusDot
            indicator={printerIndicator(printer)}
            icon={<Printer size={16} aria-hidden />}
            title={printer.detail ?? undefined}
          />
        </div>

        <div className="h-huge w-px bg-primary-raise" aria-hidden />

        <div className="flex items-center gap-md">
          {activeShift ? (
            <span className={`h-md w-md rounded-pill ${SHIFT_DOT_CLASS[activeShift.code]}`} aria-hidden />
          ) : null}
          <span className="text-micro-cap uppercase">Turno: {activeShift ? activeShift.code : 'Cerrado'}</span>
        </div>

        <time className="font-mono text-display-md tabular" dateTime={now.toISOString()}>
          {formatClock(now)}
        </time>
      </div>
    </header>
  )
}
