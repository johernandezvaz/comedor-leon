import { formatDate, formatInt, formatTime, isoToDisplayDate } from '@comedor/shared'
import { CircleAlert, FileSpreadsheet } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ShiftBadge, VisitorBadge } from '../components/Badges'
import { Page } from '../components/Layout'
import { RecordFiltersCard, useRecordFilters } from '../components/RecordFilters'
import { TotalsCards } from '../components/StatCard'
import { Button, Card, EmptyRow, ErrorBanner, Pagination, Spinner, TD, TH, TR } from '../components/ui'
import { api, ApiError, download, type Schemas } from '../lib/api'
import { useToast } from '../lib/toast'

type ByDate = Schemas['ByDateOut']
type RecordPage = Schemas['RecordPageOut']
type Tab = 'date' | 'employee'

const LIMIT = 100

export function reportFilename(from: string, to: string): string {
  return `Comedor_Reporte_${from}_a_${to}.xlsx`
}

export function ReportsPage() {
  const toast = useToast()
  const filters = useRecordFilters('month')
  const { query, rangeError } = filters
  const [tab, setTab] = useState<Tab>('date')
  const [byDate, setByDate] = useState<ByDate | null>(null)
  const [records, setRecords] = useState<RecordPage | null>(null)
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [serverRangeError, setServerRangeError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const handle = (err: unknown) => {
    if (err instanceof ApiError && err.field === 'date_to') setServerRangeError(err.message)
    else setError(err instanceof ApiError ? err.message : 'No se pudo cargar el reporte.')
  }

  const loadByDate = useCallback(async () => {
    if (rangeError) return
    try {
      setByDate(await api.get<ByDate>('/api/reports/by-date', { query: { ...query } }))
      setError(null)
      setServerRangeError(null)
    } catch (err) {
      handle(err)
    }
  }, [query, rangeError])

  const loadRecords = useCallback(async () => {
    if (rangeError) return
    try {
      setRecords(await api.get<RecordPage>('/api/reports/by-employee', { query: { ...query, limit: LIMIT, offset } }))
    } catch (err) {
      handle(err)
    }
  }, [query, rangeError, offset])

  useEffect(() => void loadByDate(), [loadByDate])
  useEffect(() => {
    if (tab === 'employee') void loadRecords()
  }, [tab, loadRecords])
  useEffect(() => setOffset(0), [query])

  const exportExcel = async () => {
    setExporting(true)
    try {
      const name = await download('/api/reports/export.xlsx', { ...query }, reportFilename(query.date_from, query.date_to))
      toast('success', 'Reporte descargado', name)
    } catch (err) {
      toast('error', 'No se pudo generar el Excel', err instanceof ApiError ? err.message : undefined)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Page
      title="Reportes"
      actions={
        <Button variant="primary" icon={FileSpreadsheet} busy={exporting} disabled={!!rangeError} onClick={() => void exportExcel()}>
          Exportar a Excel
        </Button>
      }
    >
      <RecordFiltersCard filters={filters} error={serverRangeError} />

      {error && (
        <ErrorBanner>
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
          {error}
        </ErrorBanner>
      )}

      {!byDate ? (
        !error && <Spinner />
      ) : (
        <>
          <TotalsCards totals={byDate.totals} />
          <Card flush>
            <div role="tablist" aria-label="Tipo de reporte" className="flex gap-xs border-b border-hairline px-xl">
              <TabButton active={tab === 'date'} onClick={() => setTab('date')}>
                Por fecha
              </TabButton>
              <TabButton active={tab === 'employee'} onClick={() => setTab('employee')}>
                Por empleado
              </TabButton>
            </div>
            {tab === 'date' ? <ByDateTable data={byDate} /> : <ByEmployeeTable data={records} offset={offset} onPage={setOffset} />}
          </Card>
        </>
      )}
    </Page>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick(): void; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`-mb-px border-b-2 px-md py-md text-body-strong ${
        active ? 'border-action text-action' : 'border-transparent text-ink-mute hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

function ByDateTable({ data }: { data: ByDate }) {
  const num = `${TD} text-right font-mono text-mono-data`
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH}>Fecha</th>
            <th className={`${TH} text-right`}>Total</th>
            <th className={`${TH} text-right`}>Desayunos</th>
            <th className={`${TH} text-right`}>Comidas</th>
            <th className={`${TH} text-right`}>Cenas</th>
            <th className={`${TH} text-right`}>Visitantes</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((d) => (
            <tr key={d.service_date} className={`${TR} ${d.total === 0 ? 'text-ink-faint' : ''}`}>
              <td className={`${TD} font-mono text-mono-data`}>{isoToDisplayDate(d.service_date)}</td>
              <td className={`${num} font-semibold`}>{formatInt(d.total)}</td>
              <td className={num}>{formatInt(d.desayuno)}</td>
              <td className={num}>{formatInt(d.comida)}</td>
              <td className={num}>{formatInt(d.cena)}</td>
              <td className={num}>{formatInt(d.visitors)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-primary bg-canvas-soft">
            <td className={`${TD} text-body-strong`}>Total</td>
            <td className={`${num} font-bold`}>{formatInt(data.totals.total)}</td>
            <td className={`${num} font-bold`}>{formatInt(data.totals.desayuno)}</td>
            <td className={`${num} font-bold`}>{formatInt(data.totals.comida)}</td>
            <td className={`${num} font-bold`}>{formatInt(data.totals.cena)}</td>
            <td className={`${num} font-bold`}>{formatInt(data.totals.visitors)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function ByEmployeeTable({ data, offset, onPage }: { data: RecordPage | null; offset: number; onPage(n: number): void }) {
  if (!data) return <div className="p-xl"><Spinner /></div>
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${TH} text-right`}>Número</th>
              <th className={TH}>Nombre</th>
              <th className={TH}>Departamento</th>
              <th className={TH}>Fecha</th>
              <th className={TH}>Hora</th>
              <th className={TH}>Turno</th>
              <th className={`${TH} text-right`}>Folio</th>
              <th className={TH}>Autorizado por</th>
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 && <EmptyRow colSpan={8}>No hay registros con estos filtros.</EmptyRow>}
            {data.items.map((r) => (
              <tr key={r.id} className={TR}>
                <td className={`${TD} text-right font-mono text-mono-data`}>
                  {r.type === 'VISITOR' ? <VisitorBadge /> : r.employee_number}
                </td>
                <td className={TD}>{r.type === 'VISITOR' ? (r.visitor_name ?? '—') : r.name}</td>
                <td className={`${TD} text-ink-mute`}>{r.type === 'VISITOR' ? '—' : r.department}</td>
                <td className={`${TD} font-mono text-mono-data`}>{formatDate(r.created_at)}</td>
                <td className={`${TD} font-mono text-mono-data`}>{formatTime(r.created_at)}</td>
                <td className={TD}>
                  <ShiftBadge code={r.shift_code} />
                </td>
                <td className={`${TD} text-right font-mono text-mono-data`}>{r.folio}</td>
                <td className={`${TD} text-ink-mute`}>{r.authorized_by_name ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination offset={offset} count={data.items.length} total={data.total} limit={LIMIT} onChange={onPage} />
    </>
  )
}
