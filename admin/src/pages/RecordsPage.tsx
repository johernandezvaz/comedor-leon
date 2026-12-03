import { formatDate, formatTime } from '@comedor/shared'
import { CircleAlert, CircleCheck, LoaderCircle, Printer, RotateCcw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ShiftBadge, VisitorBadge } from '../components/Badges'
import { Page } from '../components/Layout'
import { RecordFiltersCard, useRecordFilters } from '../components/RecordFilters'
import { Button, Card, EmptyRow, ErrorBanner, Pagination, Spinner, TD, TH, TR } from '../components/ui'
import { api, ApiError, type Schemas } from '../lib/api'
import { applyJobEvent, isFinal, JOB_LABEL, type JobState } from '../lib/printJobs'
import { useSession } from '../lib/session'
import { useToast } from '../lib/toast'
import { useServerEvents } from '../lib/useServerEvents'

type Record_ = Schemas['RecordOut']
type PageData = Schemas['RecordPageOut']

const LIMIT = 50

export function RecordsPage() {
  const { isAdmin } = useSession()
  const toast = useToast()
  const filters = useRecordFilters('today')
  const { query, rangeError } = filters
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<PageData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [serverRangeError, setServerRangeError] = useState<string | null>(null)
  const [jobs, setJobs] = useState<Map<number, JobState>>(new Map())
  const [sending, setSending] = useState<number | null>(null)
  const reload = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    if (rangeError) return
    try {
      const page = await api.get<PageData>('/api/reports/by-employee', {
        query: { ...query, limit: LIMIT, offset, newest_first: true }
      })
      setData(page)
      setError(null)
      setServerRangeError(null)
    } catch (err) {
      if (err instanceof ApiError && err.field === 'date_to') setServerRangeError(err.message)
      else setError(err instanceof ApiError ? err.message : 'No se pudieron cargar los registros.')
    }
  }, [query, rangeError, offset])

  useEffect(() => void load(), [load])
  useEffect(() => setOffset(0), [query])

  useServerEvents((name, payload) => {
    if (name === 'print_job_created' || name === 'print_job_updated') {
      setJobs((j) => applyJobEvent(j, payload))
    }
    if (name === 'record_created' || name === 'record_printed') {
      window.clearTimeout(reload.current)
      reload.current = window.setTimeout(() => void load(), 400)
    }
  })

  useEffect(() => {
    const pending = [...jobs.entries()].filter(([, j]) => !isFinal(j.status))
    if (pending.length === 0) return
    const id = window.setTimeout(() => {
      for (const [, j] of pending) {
        api
          .get<Schemas['PrintJobOut']>(`/api/print-jobs/${j.id}`)
          .then((job) => setJobs((m) => applyJobEvent(m, { ...job })))
          .catch(() => undefined)
      }
    }, 10_000)
    return () => window.clearTimeout(id)
  }, [jobs])

  const reprint = async (rec: Record_) => {
    setSending(rec.id)
    try {
      const job = await api.post<Schemas['PrintJobOut']>(`/api/records/${rec.id}/reprint`, {})
      setJobs((m) => applyJobEvent(m, { ...job }))
      toast('info', 'Reimpresión enviada a la tablet', `Folio ${rec.folio}`)
    } catch (err) {
      toast('error', 'No se pudo reimprimir', err instanceof ApiError ? err.message : undefined)
    } finally {
      setSending(null)
    }
  }

  const announced = useRef<Set<number>>(new Set())
  useEffect(() => {
    for (const j of jobs.values()) {
      if (!isFinal(j.status) || announced.current.has(j.id)) continue
      announced.current.add(j.id)
      if (j.status === 'PRINTED') toast('success', 'Ticket reimpreso')
      else toast('error', 'La tablet no pudo imprimir', j.error ?? undefined)
    }
  }, [jobs, toast])

  const cols = isAdmin ? 9 : 8

  return (
    <Page title="Registros">
      <RecordFiltersCard filters={filters} error={serverRangeError} />

      {error && (
        <ErrorBanner>
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
          {error}
        </ErrorBanner>
      )}

      <Card flush>
        {!data ? (
          <div className="p-xl">{!error && <Spinner />}</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={TH}>Fecha</th>
                    <th className={TH}>Hora</th>
                    <th className={`${TH} text-right`}>Número</th>
                    <th className={TH}>Nombre</th>
                    <th className={TH}>Departamento</th>
                    <th className={TH}>Turno</th>
                    <th className={`${TH} text-right`}>Folio</th>
                    <th className={TH}>Ticket</th>
                    {isAdmin && <th className={`${TH} text-right`}>Acción</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 && <EmptyRow colSpan={cols}>No hay registros con estos filtros.</EmptyRow>}
                  {data.items.map((r) => (
                    <tr key={r.id} className={TR}>
                      <td className={`${TD} font-mono text-mono-data`}>{formatDate(r.created_at)}</td>
                      <td className={`${TD} font-mono text-mono-data`}>{formatTime(r.created_at)}</td>
                      <td className={`${TD} text-right font-mono text-mono-data`}>
                        {r.type === 'VISITOR' ? <VisitorBadge /> : r.employee_number}
                      </td>
                      <td className={TD}>{r.type === 'VISITOR' ? (r.visitor_name ?? '—') : r.name}</td>
                      <td className={`${TD} text-ink-mute`}>
                        {r.type === 'VISITOR' ? `Autorizó: ${r.authorized_by_name ?? '—'}` : r.department}
                      </td>
                      <td className={TD}>
                        <ShiftBadge code={r.shift_code} />
                      </td>
                      <td className={`${TD} text-right font-mono text-mono-data`}>{r.folio}</td>
                      <td className={TD}>
                        <TicketStatus printed={r.printed} job={jobs.get(r.id)} />
                      </td>
                      {isAdmin && (
                        <td className={`${TD} text-right`}>
                          <Button size="sm" variant="ghost" icon={RotateCcw} busy={sending === r.id}
                            disabled={!!jobs.get(r.id) && !isFinal(jobs.get(r.id)!.status)}
                            onClick={() => void reprint(r)}>
                            Reimprimir
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination offset={offset} count={data.items.length} total={data.total} limit={LIMIT} onChange={setOffset} />
          </>
        )}
      </Card>
    </Page>
  )
}

function TicketStatus({ printed, job }: { printed: boolean; job: JobState | undefined }) {
  if (job) {
    if (job.status === 'PRINTED') {
      return (
        <span className="inline-flex items-center gap-xs text-semantic-success">
          <CircleCheck size={14} aria-hidden /> {JOB_LABEL.PRINTED}
        </span>
      )
    }
    if (job.status === 'ERROR') {
      return (
        <span className="inline-flex items-center gap-xs text-semantic-error" title={job.error ?? undefined}>
          <CircleAlert size={14} aria-hidden /> {JOB_LABEL.ERROR}
          {job.error && <span className="max-w-kiosk-input truncate text-caption">· {job.error}</span>}
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-xs text-action">
        <LoaderCircle size={14} className="animate-spin" aria-hidden /> {JOB_LABEL[job.status]}
      </span>
    )
  }
  return printed ? (
    <span className="inline-flex items-center gap-xs text-ink-mute">
      <Printer size={14} aria-hidden /> Impreso
    </span>
  ) : (
    <span className="inline-flex items-center gap-xs text-semantic-warning">
      <TriangleAlert size={14} aria-hidden /> No impreso
    </span>
  )
}
