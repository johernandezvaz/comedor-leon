import { CircleAlert, CircleCheck, DatabaseBackup, Printer, Save } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Page } from '../components/Layout'
import { Button, Card, ErrorBanner, Spinner, TextField } from '../components/ui'
import { api, ApiError, download, type Schemas } from '../lib/api'
import { SHIFT_TEXT_CLASS } from '../lib/labels'
import { fromParts, minuteOptions, toParts, validateShiftDrafts, type Period, type ShiftDraft } from '../lib/settingsForm'
import { useToast } from '../lib/toast'

type Settings = Schemas['SettingsOut']
type BackupCheck = Schemas['BackupCheckOut']

export function SettingsPage() {
  const [data, setData] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .get<Settings>('/api/settings')
      .then(setData)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'No se pudieron cargar los ajustes.'))
  }, [])

  return (
    <Page title="Ajustes">
      {error && (
        <ErrorBanner>
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
          {error}
        </ErrorBanner>
      )}
      {!data ? (
        !error && <Spinner />
      ) : (
        <div className="grid grid-cols-1 items-start gap-xl xl:grid-cols-2">
          <GeneralCard data={data} onSaved={setData} />
          <ShiftsCard data={data} onSaved={setData} />
          <BackupCard />
          <Card title="Impresora">
            <p className="flex items-start gap-sm text-body-md text-ink-mute">
              <Printer size={16} className="mt-px shrink-0" aria-hidden />
              La impresora y el modo de impresión (USB directo o por driver de Windows) se configuran en cada tablet:
              presione Ctrl+Shift+A en la tablet e identifíquese con un usuario administrador. El estado de cada impresora se ve en
              Dispositivos.
            </p>
          </Card>
        </div>
      )}
    </Page>
  )
}

type GeneralField = 'company_title' | 'ticket_footer' | 'visitor_number'

function GeneralCard({ data, onSaved }: { data: Settings; onSaved(s: Settings): void }) {
  const toast = useToast()
  const [form, setForm] = useState({
    company_title: data.company_title,
    ticket_footer: data.ticket_footer,
    visitor_number: data.visitor_number
  })
  const [errors, setErrors] = useState<Partial<Record<GeneralField, string>>>({})
  const [busy, setBusy] = useState(false)
  const dirty =
    form.company_title !== data.company_title ||
    form.ticket_footer !== data.ticket_footer ||
    form.visitor_number !== data.visitor_number

  const set = (key: GeneralField) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = key === 'visitor_number' ? e.target.value.replace(/\D/g, '').slice(0, 8) : e.target.value
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((er) => ({ ...er, [key]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found: Partial<Record<GeneralField, string>> = {}
    if (!form.company_title.trim()) found.company_title = 'Capture el título.'
    if (!form.ticket_footer.trim()) found.ticket_footer = 'Capture el pie del ticket.'
    if (!form.visitor_number) found.visitor_number = 'Capture el número.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      const saved = await api.put<Settings>('/api/settings', form)
      onSaved(saved)
      setForm({ company_title: saved.company_title, ticket_footer: saved.ticket_footer, visitor_number: saved.visitor_number })
      toast('success', 'Ajustes guardados', 'Las tablets los aplican de inmediato.')
    } catch (err) {
      if (err instanceof ApiError && err.field && err.field in form) setErrors({ [err.field]: err.message })
      else toast('error', 'No se pudo guardar', err instanceof ApiError ? err.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Generales">
      <form onSubmit={submit} className="flex flex-col gap-lg" noValidate>
        <TextField label="Título del ticket y del reporte" value={form.company_title} maxLength={60}
          onChange={set('company_title')} error={errors.company_title}
          help="Aparece en el encabezado del ticket, en la tablet y en el Excel." />
        <TextField label="Pie del ticket" value={form.ticket_footer} maxLength={60}
          onChange={set('ticket_footer')} error={errors.ticket_footer} />
        <TextField label="Número de visitante" inputMode="numeric" value={form.visitor_number}
          onChange={set('visitor_number')} error={errors.visitor_number} className="font-mono text-mono-data"
          help="Al teclearlo en la tablet se pide el PIN de un administrador. No puede ser el de un empleado." />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" icon={Save} busy={busy} disabled={!dirty}>
            Guardar
          </Button>
        </div>
      </form>
    </Card>
  )
}

function toDrafts(s: Settings): ShiftDraft[] {
  return s.shifts.map((x) => ({
    code: x.code,
    label: x.label,
    start_time: x.start_time.slice(0, 5),
    end_time: x.end_time.slice(0, 5),
    enabled: x.enabled
  }))
}

function ShiftsCard({ data, onSaved }: { data: Settings; onSaved(s: Settings): void }) {
  const toast = useToast()
  const [drafts, setDrafts] = useState<ShiftDraft[]>(() => toDrafts(data))
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const errors = validateShiftDrafts(drafts)
  const dirty = JSON.stringify(drafts) !== JSON.stringify(toDrafts(data))

  const update = (code: ShiftDraft['code'], patch: Partial<ShiftDraft>) => {
    setDrafts((ds) => ds.map((d) => (d.code === code ? { ...d, ...patch } : d)))
    setServerError(null)
  }

  const save = async () => {
    setBusy(true)
    try {
      const saved = await api.put<Settings>('/api/settings/shifts', {
        shifts: drafts.map(({ code, start_time, end_time, enabled }) => ({ code, start_time, end_time, enabled }))
      })
      onSaved(saved)
      setDrafts(toDrafts(saved))
      toast('success', 'Horarios guardados', 'Las tablets los aplican de inmediato.')
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'No se pudieron guardar los horarios.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Horarios de turno">
      <div className="flex flex-col gap-lg">
        <p className="text-caption text-ink-mute">
          Fuera de estos horarios la tablet no registra. Un registro por empleado por turno al día.
        </p>
        {drafts.map((d) => (
          <div key={d.code} className="flex flex-col gap-xs border-b border-hairline pb-lg last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-md">
              <label className="flex w-32 items-center gap-sm text-heading-sm">
                <input type="checkbox" checked={d.enabled} onChange={(e) => update(d.code, { enabled: e.target.checked })}
                  className="h-lg w-lg accent-action" />
                <span className={d.enabled ? SHIFT_TEXT_CLASS[d.code] : 'text-ink-faint'}>{d.label}</span>
              </label>
              <span className="inline-flex items-center gap-sm">
                <TimeSelect label={`Inicio de ${d.label}`} value={d.start_time} disabled={!d.enabled}
                  onChange={(v) => update(d.code, { start_time: v })} />
                <span className="text-body-md text-ink-mute">a</span>
                <TimeSelect label={`Fin de ${d.label}`} value={d.end_time} disabled={!d.enabled}
                  onChange={(v) => update(d.code, { end_time: v })} />
              </span>
            </div>
            {errors[d.code] && <p className="text-caption text-semantic-error">{errors[d.code]}</p>}
          </div>
        ))}
        {serverError && <ErrorBanner>{serverError}</ErrorBanner>}
        <div className="flex justify-end gap-sm">
          {dirty && (
            <Button onClick={() => setDrafts(toDrafts(data))} disabled={busy}>
              Descartar
            </Button>
          )}
          <Button variant="primary" icon={Save} busy={busy} disabled={!dirty || Object.keys(errors).length > 0}
            onClick={() => void save()}>
            Guardar horarios
          </Button>
        </div>
      </div>
    </Card>
  )
}

const SELECT =
  'h-button-md rounded-sm border border-hairline bg-canvas px-sm text-body-md text-ink focus:border-action disabled:bg-canvas-soft disabled:text-ink-faint'

/** Hora en formato hh:mm AM/PM con tres listas (no depende del idioma de Windows). */
function TimeSelect({ label, value, disabled, onChange }: {
  label: string
  value: string
  disabled?: boolean
  onChange(v: string): void
}) {
  const parts = toParts(value)
  const set = (patch: Partial<typeof parts>) => onChange(fromParts({ ...parts, ...patch }))
  return (
    <span role="group" aria-label={label} className="inline-flex items-center gap-xs font-mono text-mono-data">
      <select aria-label={`${label}: hora`} className={SELECT} value={parts.hour} disabled={disabled}
        onChange={(e) => set({ hour: Number(e.target.value) })}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
          <option key={h} value={h}>
            {String(h).padStart(2, '0')}
          </option>
        ))}
      </select>
      :
      <select aria-label={`${label}: minutos`} className={SELECT} value={parts.minute} disabled={disabled}
        onChange={(e) => set({ minute: Number(e.target.value) })}>
        {minuteOptions(parts.minute).map((m) => (
          <option key={m} value={m}>
            {String(m).padStart(2, '0')}
          </option>
        ))}
      </select>
      <select aria-label={`${label}: AM o PM`} className={SELECT} value={parts.period} disabled={disabled}
        onChange={(e) => set({ period: e.target.value as Period })}>
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </span>
  )
}

function BackupCard() {
  const toast = useToast()
  const [check, setCheck] = useState<BackupCheck | null>(null)
  const [busy, setBusy] = useState(false)

  const runCheck = useCallback(() => {
    api
      .get<BackupCheck>('/api/backup/check')
      .then(setCheck)
      .catch(() => setCheck({ ok: false, version: null, message: 'No se pudo verificar pg_dump.' }))
  }, [])
  useEffect(runCheck, [runCheck])

  const backup = async () => {
    setBusy(true)
    try {
      const name = await download('/api/backup', {}, 'comedor_respaldo.dump')
      toast('success', 'Respaldo descargado', name)
    } catch (err) {
      toast('error', 'No se pudo generar el respaldo', err instanceof ApiError ? err.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Respaldo de la base de datos">
      <div className="flex flex-col gap-lg text-body-md">
        <p className="text-ink-mute">
          Descarga una copia completa (empleados, registros, usuarios y ajustes) en formato de PostgreSQL. Guárdela fuera
          del servidor. La restauración la hace soporte técnico siguiendo el manual.
        </p>
        {check &&
          (check.ok ? (
            <p className="flex items-center gap-sm text-caption text-semantic-success">
              <CircleCheck size={14} aria-hidden /> {check.version}
            </p>
          ) : (
            <ErrorBanner>
              <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
              {check.message}
            </ErrorBanner>
          ))}
        <div className="flex justify-end">
          <Button variant="primary" icon={DatabaseBackup} busy={busy} disabled={!check?.ok} onClick={() => void backup()}>
            {busy ? 'Generando respaldo…' : 'Descargar respaldo'}
          </Button>
        </div>
      </div>
    </Card>
  )
}
