import { Ban, Check, CircleAlert, Copy, Plus, Tablet, TriangleAlert } from 'lucide-react'
import { formatDateTime } from '@comedor/shared'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Page } from '../components/Layout'
import { Modal } from '../components/Modal'
import { Button, Card, Dot, EmptyRow, ErrorBanner, Spinner, TD, TextField, TH, TR } from '../components/ui'
import { api, ApiError, type Schemas } from '../lib/api'
import { useToast } from '../lib/toast'

type Device = Schemas['DeviceOut']
type Created = Schemas['DeviceCreatedOut']

const POLL_MS = 15_000

const PRINTER: Record<Device['printer_status'], { text: string; className: string; dot: string }> = {
  READY: { text: 'Lista', className: 'text-semantic-success', dot: 'bg-semantic-success' },
  ERROR: { text: 'Con error', className: 'text-semantic-error', dot: 'bg-semantic-error' },
  UNKNOWN: { text: 'Sin datos', className: 'text-ink-faint', dot: 'bg-ink-faint' }
}

export function DevicesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<Device[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [revoking, setRevoking] = useState<Device | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await api.get<Device[]>('/api/devices'))
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar la lista.')
    }
  }, [])

  useEffect(() => {
    void load()
    const id = window.setInterval(() => void load(), POLL_MS)
    return () => window.clearInterval(id)
  }, [load])

  return (
    <Page
      title="Dispositivos"
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
          Nueva tablet
        </Button>
      }
    >
      <p className="text-body-md text-ink-mute">
        Cada tablet del comedor se vincula con un token. La impresora y el modo de impresión se configuran en la propia
        tablet (Ctrl+Shift+A).
      </p>
      {error && (
        <ErrorBanner>
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
          {error}
        </ErrorBanner>
      )}
      <Card flush>
        {!rows ? (
          <div className="p-xl">{!error && <Spinner />}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={TH}>Tablet</th>
                  <th className={TH}>Conexión</th>
                  <th className={TH}>Impresora</th>
                  <th className={TH}>Versión</th>
                  <th className={TH}>Alta</th>
                  <th className={`${TH} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <EmptyRow colSpan={6}>Aún no hay tablets. Dé de alta una con «Nueva tablet».</EmptyRow>}
                {rows.map((d) => {
                  const printer = d.online ? PRINTER[d.printer_status] : PRINTER.UNKNOWN
                  return (
                    <tr key={d.id} className={TR}>
                      <td className={TD}>
                        <span className={`inline-flex items-center gap-sm ${d.is_active ? '' : 'text-ink-faint'}`}>
                          <Tablet size={16} aria-hidden className="text-ink-mute" />
                          {d.name}
                        </span>
                      </td>
                      <td className={TD}>
                        {!d.is_active ? (
                          <span className="inline-flex items-center gap-sm text-ink-faint">
                            <Dot className="bg-ink-faint" /> Revocada {d.revoked_at && `el ${formatDateTime(d.revoked_at)}`}
                          </span>
                        ) : d.online ? (
                          <span className="inline-flex items-center gap-sm text-semantic-success">
                            <Dot className="bg-semantic-success" /> Conectada
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-sm text-semantic-warning">
                            <Dot className="bg-semantic-warning" />
                            {d.last_seen_at ? `Sin conexión · última vez ${formatDateTime(d.last_seen_at)}` : 'Nunca se ha conectado'}
                          </span>
                        )}
                      </td>
                      <td className={TD}>
                        {d.is_active && (
                          <span className={`inline-flex items-center gap-sm ${printer.className}`} title={d.printer_detail ?? undefined}>
                            <Dot className={printer.dot} /> {printer.text}
                            {d.online && d.printer_status === 'ERROR' && d.printer_detail && (
                              <span className="text-ink-mute">· {d.printer_detail}</span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className={`${TD} font-mono text-mono-data text-ink-mute`}>{d.app_version ?? '—'}</td>
                      <td className={`${TD} text-ink-mute`}>{formatDateTime(d.created_at)}</td>
                      <td className={`${TD} text-right`}>
                        {d.is_active && (
                          <Button size="sm" variant="ghost" icon={Ban} className="text-semantic-error hover:bg-semantic-error-tint"
                            onClick={() => setRevoking(d)}>
                            Revocar
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {creating && <CreateDialog onClose={() => setCreating(false)} onCreated={() => void load()} />}
      {revoking && (
        <RevokeDialog
          device={revoking}
          onClose={() => setRevoking(null)}
          onDone={() => {
            toast('success', 'Tablet revocada', revoking.name)
            setRevoking(null)
            void load()
          }}
        />
      )}
    </Page>
  )
}

function CreateDialog({ onClose, onCreated }: { onClose(): void; onCreated(): void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<Created | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Capture un nombre, por ejemplo «Tablet entrada».')
      return
    }
    setBusy(true)
    try {
      setCreated(await api.post<Created>('/api/devices', { name }))
      onCreated()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo dar de alta.')
    } finally {
      setBusy(false)
    }
  }

  if (created) {
    return (
      <Modal
        title="Tablet dada de alta"
        onClose={onClose}
        accent="border-t-semantic-success"
        footer={
          <Button variant="primary" onClick={onClose}>
            Listo, ya lo copié
          </Button>
        }
      >
        <div className="flex flex-col gap-lg text-body-md text-ink">
          <p>
            Capture este token en la configuración de <strong>{created.device.name}</strong> (Ctrl+Shift+A en la tablet).
          </p>
          <TokenBox token={created.token} />
          <p className="flex items-start gap-sm rounded-sm bg-semantic-warning-tint p-md text-caption text-semantic-warning">
            <TriangleAlert size={14} className="mt-px shrink-0" aria-hidden />
            Por seguridad, el token solo se muestra ahora. Si se pierde, revoque la tablet y dé de alta otra.
          </p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      title="Nueva tablet"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="device-form" variant="primary" icon={Plus} busy={busy}>
            Dar de alta
          </Button>
        </>
      }
    >
      <form id="device-form" onSubmit={submit} noValidate>
        <TextField label="Nombre" value={name} maxLength={80} autoComplete="off" error={error}
          onChange={(e) => {
            setName(e.target.value)
            setError(null)
          }}
          help="Para identificarla en el Dashboard, por ejemplo «Tablet entrada»." />
      </form>
    </Modal>
  )
}

function TokenBox({ token }: { token: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      // navigator.clipboard solo existe en contextos seguros (https o localhost).
      await navigator.clipboard.writeText(token)
    } catch {
      ref.current?.select()
      document.execCommand('copy')
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="flex gap-sm">
      <input ref={ref} readOnly value={token} aria-label="Token de la tablet" onFocus={(e) => e.target.select()}
        className="h-button-md min-w-0 flex-1 rounded-sm border border-hairline bg-canvas-soft px-md font-mono text-mono-data text-ink" />
      <Button icon={copied ? Check : Copy} onClick={() => void copy()} data-autofocus>
        {copied ? 'Copiado' : 'Copiar'}
      </Button>
    </div>
  )
}

function RevokeDialog({ device, onClose, onDone }: { device: Device; onClose(): void; onDone(): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setBusy(true)
    try {
      await api.post(`/api/devices/${device.id}/revoke`)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo revocar.')
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Revocar tablet"
      onClose={onClose}
      accent="border-t-semantic-error"
      footer={
        <>
          <Button onClick={onClose} data-autofocus>
            Cancelar
          </Button>
          <Button variant="danger" icon={Ban} busy={busy} onClick={() => void confirm()}>
            Revocar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md text-body-md text-ink">
        <p>
          <strong>{device.name}</strong>
        </p>
        <p className="text-ink-mute">
          La tablet deja de registrar comidas de inmediato y su token ya no sirve. Esto no se puede deshacer: para volver a
          usarla, dé de alta una tablet nueva.
        </p>
        {error && <ErrorBanner>{error}</ErrorBanner>}
      </div>
    </Modal>
  )
}
