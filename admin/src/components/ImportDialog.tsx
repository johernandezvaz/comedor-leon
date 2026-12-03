/**
 * Importación de empleados en 3 pasos: elegir archivo → vista previa → resultado.
 * El servidor clasifica las filas; al confirmar las vuelve a validar.
 */
import { CircleAlert, CircleCheck, FileSpreadsheet, FileUp, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { api, ApiError, type Schemas } from '../lib/api'
import { ACTION_LABEL, finalSummary, rowsToApply, summaryText, type ImportRow } from '../lib/importRows'
import { Modal } from './Modal'
import { Button, ErrorBanner, Spinner, TD_WRAP as TD, TH, TR } from './ui'

type Preview = Schemas['ImportPreviewOut']
type Result = Schemas['ImportResultOut']

const ACTION_CLASS: Record<ImportRow['action'], string> = {
  NEW: 'bg-semantic-success-tint text-semantic-success',
  UPDATE: 'bg-action-tint text-action',
  UNCHANGED: 'bg-canvas-soft text-ink-mute',
  ERROR: 'bg-semantic-error-tint text-semantic-error'
}

export function ImportDialog({ onClose, onImported }: { onClose(): void; onImported(): void }) {
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [dragging, setDragging] = useState(false)

  const upload = async (file: File) => {
    setBusy(true)
    setError(null)
    setPreview(null)
    const form = new FormData()
    form.append('file', file)
    try {
      const p = await api.upload<Preview>('/api/employees/import/preview', form)
      setPreview(p)
      setOnlyErrors(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo leer el archivo.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const apply = async () => {
    if (!preview) return
    setBusy(true)
    setError(null)
    try {
      const r = await api.post<Result>('/api/employees/import/apply', { rows: rowsToApply(preview.rows) })
      setResult(r)
      onImported()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo importar.')
    } finally {
      setBusy(false)
    }
  }

  const toApply = preview ? preview.summary.new + preview.summary.update : 0
  const final = preview && result ? finalSummary(preview, result) : null
  const shown = preview ? (onlyErrors ? preview.rows.filter((r) => r.action === 'ERROR') : preview.rows) : []

  let footer
  if (result) {
    footer = (
      <Button variant="primary" onClick={onClose}>
        Listo
      </Button>
    )
  } else if (preview) {
    footer = (
      <>
        <Button onClick={() => setPreview(null)}>Elegir otro archivo</Button>
        <Button variant="primary" icon={Upload} busy={busy} disabled={toApply === 0} onClick={() => void apply()}>
          {toApply === 0 ? 'Nada que importar' : `Importar ${new Intl.NumberFormat('es-MX').format(toApply)}`}
        </Button>
      </>
    )
  } else {
    footer = <Button onClick={onClose}>Cancelar</Button>
  }

  return (
    <Modal title="Importar empleados" onClose={onClose} size="lg" footer={footer}>
      <div className="flex flex-col gap-lg">
        {error && (
          <ErrorBanner>
            <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
            {error}
          </ErrorBanner>
        )}

        {final ? (
          <div className="flex flex-col gap-md">
            <p className="flex items-center gap-sm text-heading-sm text-semantic-success">
              <CircleCheck size={18} aria-hidden /> Importación terminada
            </p>
            <p className="text-body-md text-ink">{summaryText(final.summary)}</p>
            {final.errorRows.length > 0 && (
              <p className="text-caption text-ink-mute">
                Filas con error que no se guardaron: {final.errorRows.join(', ')}.
              </p>
            )}
          </div>
        ) : preview ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-md">
              <p className="flex items-center gap-sm text-body-strong text-ink">
                <FileSpreadsheet size={16} aria-hidden className="text-ink-mute" /> {preview.filename}
              </p>
              {preview.summary.error > 0 && (
                <label className="flex items-center gap-sm text-body-md text-ink">
                  <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
                  Ver solo filas con error
                </label>
              )}
            </div>
            <div className="grid grid-cols-4 gap-sm">
              <SummaryTile label="Nuevos" value={preview.summary.new} tone="NEW" />
              <SummaryTile label="Actualizados" value={preview.summary.update} tone="UPDATE" />
              <SummaryTile label="Sin cambios" value={preview.summary.unchanged} tone="UNCHANGED" />
              <SummaryTile label="Con error" value={preview.summary.error} tone="ERROR" />
            </div>
            <div className="rounded-lg border border-hairline">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${TH} text-right`}>Fila</th>
                    <th className={`${TH} text-right`}>Número</th>
                    <th className={TH}>Nombre</th>
                    <th className={TH}>Departamento</th>
                    <th className={TH}>Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.row} className={TR}>
                      <td className={`${TD} text-right font-mono text-mono-data text-ink-mute`}>{r.row}</td>
                      <td className={`${TD} text-right font-mono text-mono-data`}>{r.employee_number || '—'}</td>
                      <td className={TD}>{r.full_name || '—'}</td>
                      <td className={`${TD} text-ink-mute`}>{r.department || '—'}</td>
                      <td className={`${TD} py-sm`}>
                        <span className={`inline-flex rounded-sm px-sm py-xs text-micro-cap uppercase ${ACTION_CLASS[r.action]}`}>
                          {ACTION_LABEL[r.action]}
                        </span>
                        {r.errors.length > 0 && (
                          <p className="mt-xs flex items-start gap-xs text-caption text-semantic-error">
                            <CircleAlert size={12} className="mt-px shrink-0" aria-hidden />
                            {r.errors.join(' ')}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-caption text-ink-mute">
              Las filas con error se omiten. Importar no da de baja ni reactiva empleados.
            </p>
          </>
        ) : busy ? (
          <Spinner label="Leyendo archivo…" />
        ) : (
          <>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                const file = e.dataTransfer.files[0]
                if (file) void upload(file)
              }}
              className={`flex flex-col items-center gap-sm rounded-lg border-2 border-dashed px-xxl py-huge text-center ${
                dragging ? 'border-action bg-action-tint' : 'border-hairline-strong bg-canvas-soft hover:border-action'
              }`}
            >
              <FileUp size={28} aria-hidden className="text-action" />
              <span className="text-body-strong text-ink">Arrastre aquí el archivo o haga clic para elegirlo</span>
              <span className="text-caption text-ink-mute">CSV o Excel (.xlsx), máximo 5 MB</span>
            </button>
            <input ref={input} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden" onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void upload(file)
              }} />
            <div className="rounded-sm bg-canvas-soft p-lg text-body-md text-ink">
              <p className="text-heading-sm">Formato</p>
              <p className="mt-xs text-ink-mute">
                Tres columnas: <strong className="text-ink">número</strong>, <strong className="text-ink">nombre</strong> y{' '}
                <strong className="text-ink">departamento</strong>. La primera fila puede ser el encabezado. Si un número ya
                existe, se actualizan su nombre y departamento.
              </p>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone: ImportRow['action'] }) {
  return (
    <div className={`rounded-sm px-md py-sm ${ACTION_CLASS[tone]}`}>
      <p className="font-mono text-heading-md">{new Intl.NumberFormat('es-MX').format(value)}</p>
      <p className="text-micro-cap uppercase">{label}</p>
    </div>
  )
}
