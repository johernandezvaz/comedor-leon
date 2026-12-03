import { formatDate, formatInt, formatTime, isoToDisplayDate } from '@comedor/shared'
import { CircleAlert, Printer, Tablet } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ShiftBadge, VisitorBadge } from '../components/Badges'
import { Page } from '../components/Layout'
import { Card, Dot, EmptyRow, ErrorBanner, Spinner, TD, TH, TR } from '../components/ui'
import { api, ApiError, type Schemas } from '../lib/api'
import { useServerEvents } from '../lib/useServerEvents'

type Summary = Schemas['DashboardOut']
type Device = Schemas['DeviceStatusOut']

/** Estado de tablets e impresoras: el heartbeat no emite eventos, así que se consulta cada 15 s. */
const POLL_MS = 15_000

export function DashboardPage() {
  const [data, setData] = useState<Summary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Set<number>>(new Set())
  const known = useRef<Set<number>>(new Set())
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    try {
      const next = await api.get<Summary>('/api/dashboard/summary')
      // Resalta brevemente los registros que acaban de llegar.
      const ids = next.recent.map((r) => r.id)
      if (known.current.size > 0) {
        const added = ids.filter((id) => !known.current.has(id))
        if (added.length > 0) {
          setFresh(new Set(added))
          window.setTimeout(() => setFresh(new Set()), 2500)
        }
      }
      known.current = new Set(ids)
      setData(next)
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar el resumen.')
    }
  }, [])

  // Varios eventos seguidos → una sola recarga.
  const scheduleLoad = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void load(), 300)
  }, [load])

  useEffect(() => {
    void load()
    const id = window.setInterval(() => void load(), POLL_MS)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(timer.current)
    }
  }, [load])

  const live = useServerEvents((name) => {
    if (name === 'record_created' || name === 'record_printed' || name === 'device_revoked' || name === 'hello') {
      scheduleLoad()
    }
  })

  return (
    <Page
      title="Dashboard"
      actions={
        <span className="inline-flex items-center gap-sm text-caption text-ink-mute" aria-live="polite">
          <Dot className={live ? 'bg-semantic-success' : 'bg-semantic-warning'} />
          {live ? 'En vivo' : 'Reconectando…'}
          {data && <span className="font-mono text-mono-data text-ink">· {isoToDisplayDate(data.service_date)}</span>}
        </span>
      }
    >
      {error && (
        <ErrorBanner>
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
          {error}
        </ErrorBanner>
      )}
      {!data ? (
        !error && <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-lg xl:grid-cols-4">
            <StatCard label="Total del día" value={data.today.total} stripe="border-l-primary"
              caption={`de ellos, ${formatInt(data.today.visitors)} ${data.today.visitors === 1 ? 'visitante' : 'visitantes'}`} />
            <StatCard label="Desayunos" value={data.today.desayuno} stripe="border-l-shift-desayuno" />
            <StatCard label="Comidas" value={data.today.comida} stripe="border-l-shift-comida" />
            <StatCard label="Cenas" value={data.today.cena} stripe="border-l-shift-cena" />
          </div>
          <div className="grid gap-lg admin-wide:grid-cols-3">
            <Card title="Últimos registros" flush className="admin-wide:col-span-2">
              <RecentTable rows={data.recent} fresh={fresh} />
            </Card>
            <Card title="Tablets e impresoras" className="self-start">
              <DeviceList devices={data.devices} />
            </Card>
          </div>
        </>
      )}
    </Page>
  )
}

function StatCard({ label, value, stripe, caption }: { label: string; value: number; stripe: string; caption?: string }) {
  return (
    <div className={`rounded-lg border border-l-4 border-hairline bg-canvas p-xl shadow-level-1 ${stripe}`}>
      <p className="text-micro-cap uppercase text-ink-mute">{label}</p>
      <p className="mt-sm font-mono text-display-md text-primary">{formatInt(value)}</p>
      {caption && <p className="mt-xs text-caption text-ink-mute">{caption}</p>}
    </div>
  )
}

function RecentTable({ rows, fresh }: { rows: Schemas['RecordOut'][]; fresh: Set<number> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH}>Hora</th>
            <th className={TH}>Número</th>
            <th className={TH}>Nombre</th>
            <th className={TH}>Departamento</th>
            <th className={TH}>Turno</th>
            <th className={`${TH} text-right`}>Folio</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={6}>Aún no hay registros hoy.</EmptyRow>}
          {rows.map((r) => (
            <tr key={r.id} className={`${TR} transition-colors duration-key ${fresh.has(r.id) ? 'bg-action-tint' : ''}`}>
              <td className={`${TD} font-mono text-mono-data`}>{formatTime(r.created_at)}</td>
              <td className={`${TD} font-mono text-mono-data`}>{r.type === 'VISITOR' ? <VisitorBadge /> : r.employee_number}</td>
              <td className={TD}>{r.type === 'VISITOR' ? (r.visitor_name ?? '—') : r.name}</td>
              <td className={`${TD} text-ink-mute`}>{r.type === 'VISITOR' ? `Autorizó: ${r.authorized_by_name ?? '—'}` : r.department}</td>
              <td className={TD}>
                <ShiftBadge code={r.shift_code} />
              </td>
              <td className={`${TD} text-right font-mono text-mono-data`}>
                {r.folio}
                {!r.printed && (
                  <span className="ml-sm inline-flex items-center gap-xs text-semantic-warning" title="Ticket no impreso">
                    <Printer size={14} aria-hidden />
                    <span className="sr-only">Ticket no impreso</span>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const PRINTER: Record<Device['printer_status'], { text: string; dot: string }> = {
  READY: { text: 'Impresora lista', dot: 'bg-semantic-success' },
  ERROR: { text: 'Impresora con error', dot: 'bg-semantic-warning' },
  UNKNOWN: { text: 'Impresora sin datos', dot: 'bg-ink-faint' }
}

function DeviceList({ devices }: { devices: Device[] }) {
  if (devices.length === 0) {
    return <p className="text-body-md text-ink-mute">No hay tablets dadas de alta.</p>
  }
  return (
    <ul className="flex flex-col divide-y divide-hairline">
      {devices.map((d) => {
        const printer = d.online ? PRINTER[d.printer_status] : { text: 'Impresora sin datos', dot: 'bg-ink-faint' }
        return (
          <li key={d.id} className="flex flex-col gap-xs py-md first:pt-0 last:pb-0">
            <p className="flex items-center gap-sm text-body-strong text-ink">
              <Tablet size={16} aria-hidden className="text-ink-mute" /> {d.name}
            </p>
            <p className={`flex items-center gap-sm text-caption ${d.online ? 'text-semantic-success' : 'text-semantic-warning'}`}>
              <Dot className={d.online ? 'bg-semantic-success' : 'bg-semantic-warning'} />
              {d.online ? 'Conectada' : 'Sin conexión'}
              {!d.online && d.last_seen_at && (
                <span className="text-ink-mute">· última vez {formatDate(d.last_seen_at)} {formatTime(d.last_seen_at)}</span>
              )}
              {!d.last_seen_at && <span className="text-ink-mute">· nunca se ha conectado</span>}
            </p>
            <p className="flex items-center gap-sm text-caption text-ink-mute">
              <Dot className={printer.dot} />
              {printer.text}
              {d.online && d.printer_status === 'ERROR' && d.printer_detail && <span>· {d.printer_detail}</span>}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
