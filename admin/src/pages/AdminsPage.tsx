import { CircleAlert, KeyRound, Pencil, RotateCcw, Save, ShieldCheck, UserMinus, UserPlus, Wand2 } from 'lucide-react'
import { formatDateTime } from '@comedor/shared'
import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Page } from '../components/Layout'
import { Modal } from '../components/Modal'
import { Button, Card, Dot, EmptyRow, ErrorBanner, FieldShell, inputClass, SelectField, Spinner, TD, TextField, TH, TR } from '../components/ui'
import { api, ApiError, type Schemas } from '../lib/api'
import { ROLE_LABEL } from '../lib/labels'
import { useSession } from '../lib/session'
import { PIN_RE, temporaryPassword } from '../lib/settingsForm'
import { useToast } from '../lib/toast'

type Admin = Schemas['AdminOut']
type Role = Admin['role']

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; admin: Admin }
  | { kind: 'password'; admin: Admin }
  | { kind: 'pin'; admin: Admin }
  | { kind: 'deactivate'; admin: Admin }
  | null

export function AdminsPage() {
  const toast = useToast()
  const { me } = useSession()
  const [rows, setRows] = useState<Admin[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await api.get<Admin[]>('/api/admins'))
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar la lista.')
    }
  }, [])
  useEffect(() => void load(), [load])

  const done = async (title: string, detail?: string) => {
    setDialog(null)
    toast('success', title, detail)
    await load()
  }

  const activate = async (a: Admin) => {
    setBusyId(a.id)
    try {
      await api.post(`/api/admins/${a.id}/activate`)
      await done('Usuario reactivado', a.full_name)
    } catch (err) {
      toast('error', 'No se pudo reactivar', err instanceof ApiError ? err.message : undefined)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Page
      title="Administradores"
      actions={
        <Button variant="primary" icon={UserPlus} onClick={() => setDialog({ kind: 'create' })}>
          Nuevo usuario
        </Button>
      }
    >
      <p className="text-body-md text-ink-mute">
        Los <strong className="text-ink">administradores</strong> configuran el sistema y autorizan visitantes con su PIN.
        Los usuarios de <strong className="text-ink">consulta</strong> solo ven Dashboard, Registros y Reportes.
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
                  <th className={TH}>Nombre</th>
                  <th className={TH}>Usuario</th>
                  <th className={TH}>Rol</th>
                  <th className={TH}>Estatus</th>
                  <th className={TH}>Último acceso</th>
                  <th className={`${TH} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <EmptyRow colSpan={6}>No hay usuarios.</EmptyRow>}
                {rows.map((a) => {
                  const self = a.id === me?.id
                  return (
                    <tr key={a.id} className={TR}>
                      <td className={TD}>
                        {a.full_name}
                        {self && <span className="ml-sm text-caption text-ink-mute">(usted)</span>}
                      </td>
                      <td className={`${TD} font-mono text-mono-data`}>{a.username}</td>
                      <td className={TD}>
                        <span className="inline-flex items-center gap-xs">
                          {a.role === 'ADMIN' && <ShieldCheck size={14} aria-hidden className="text-action" />}
                          {ROLE_LABEL[a.role]}
                        </span>
                      </td>
                      <td className={TD}>
                        <AdminStatus admin={a} />
                      </td>
                      <td className={`${TD} text-ink-mute`}>{a.last_login_at ? formatDateTime(a.last_login_at) : 'Nunca'}</td>
                      <td className={`${TD} text-right`}>
                        <div className="inline-flex gap-xs">
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ kind: 'edit', admin: a })}>
                            Editar
                          </Button>
                          {!self && a.is_active && (
                            <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => setDialog({ kind: 'password', admin: a })}>
                              Contraseña
                            </Button>
                          )}
                          {a.role === 'ADMIN' && a.is_active && (
                            <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'pin', admin: a })}>
                              PIN
                            </Button>
                          )}
                          {!self &&
                            (a.is_active ? (
                              <Button size="sm" variant="ghost" icon={UserMinus}
                                className="text-semantic-error hover:bg-semantic-error-tint"
                                onClick={() => setDialog({ kind: 'deactivate', admin: a })}>
                                Desactivar
                              </Button>
                            ) : (
                              <Button size="sm" variant="ghost" icon={RotateCcw} busy={busyId === a.id} onClick={() => void activate(a)}>
                                Reactivar
                              </Button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <AdminForm
          admin={dialog.kind === 'edit' ? dialog.admin : null}
          isSelf={dialog.kind === 'edit' && dialog.admin.id === me?.id}
          onClose={() => setDialog(null)}
          onSaved={(a, created) => void done(created ? 'Usuario dado de alta' : 'Cambios guardados', a.full_name)}
        />
      )}
      {dialog?.kind === 'password' && (
        <SecretDialog
          kind="password"
          admin={dialog.admin}
          onClose={() => setDialog(null)}
          onDone={() => void done('Contraseña restablecida', `${dialog.admin.full_name} deberá cambiarla al entrar.`)}
        />
      )}
      {dialog?.kind === 'pin' && (
        <SecretDialog
          kind="pin"
          admin={dialog.admin}
          onClose={() => setDialog(null)}
          onDone={() => void done('PIN actualizado', dialog.admin.full_name)}
        />
      )}
      {dialog?.kind === 'deactivate' && (
        <DeactivateDialog
          admin={dialog.admin}
          onClose={() => setDialog(null)}
          onDone={() => void done('Usuario desactivado', dialog.admin.full_name)}
        />
      )}
    </Page>
  )
}

function AdminStatus({ admin }: { admin: Admin }) {
  if (!admin.is_active)
    return (
      <span className="inline-flex items-center gap-sm text-ink-faint">
        <Dot className="bg-ink-faint" /> Inactivo
      </span>
    )
  if (admin.must_change_credentials)
    return (
      <span className="inline-flex items-center gap-sm text-semantic-warning">
        <Dot className="bg-semantic-warning" /> Debe cambiar contraseña
      </span>
    )
  return (
    <span className="inline-flex items-center gap-sm text-semantic-success">
      <Dot className="bg-semantic-success" /> Activo
    </span>
  )
}

type Field = 'username' | 'full_name' | 'role' | 'password' | 'pin'

function AdminForm({ admin, isSelf, onClose, onSaved }: {
  admin: Admin | null
  isSelf: boolean
  onClose(): void
  onSaved(a: Admin, created: boolean): void
}) {
  const [form, setForm] = useState({
    username: admin?.username ?? '',
    full_name: admin?.full_name ?? '',
    role: (admin?.role ?? 'ADMIN') as Role,
    password: '',
    pin: ''
  })
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [banner, setBanner] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Un ADMIN nuevo, o un VIEWER que pasa a ADMIN, necesita PIN.
  const needsPin = form.role === 'ADMIN' && (!admin || !admin.has_pin)
  const showPin = form.role === 'ADMIN'
  const roleNote =
    errors.role ??
    (isSelf ? 'No puede cambiar su propio rol.' : admin?.role === 'ADMIN' && form.role === 'VIEWER' ? 'Al pasar a consulta se elimina su PIN.' : null)

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = key === 'pin' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((er) => ({ ...er, [key]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBanner(null)
    const found: Partial<Record<Field, string>> = {}
    if (!admin && !/^\S+$/.test(form.username)) found.username = 'Capture el usuario, sin espacios.'
    if (!form.full_name.trim()) found.full_name = 'Capture el nombre.'
    if (!admin && form.password.length < 8) found.password = 'Mínimo 8 caracteres.'
    if (needsPin && !form.pin) found.pin = 'Un administrador necesita PIN para autorizar visitantes.'
    else if (showPin && form.pin && !PIN_RE.test(form.pin)) found.pin = 'De 4 a 6 dígitos.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    const pin = showPin && form.pin ? form.pin : null
    try {
      const saved = admin
        ? await api.put<Admin>(`/api/admins/${admin.id}`, { full_name: form.full_name, role: form.role, pin })
        : await api.post<Admin>('/api/admins', { ...form, pin })
      onSaved(saved, !admin)
    } catch (err) {
      if (err instanceof ApiError && err.field && ['username', 'full_name', 'role', 'password', 'pin'].includes(err.field)) {
        setErrors({ [err.field]: err.message })
      } else {
        setBanner(err instanceof ApiError ? err.message : 'No se pudo guardar.')
      }
      setBusy(false)
    }
  }

  return (
    <Modal
      title={admin ? 'Editar usuario' : 'Nuevo usuario'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="admin-form" variant="primary" icon={Save} busy={busy}>
            {admin ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </>
      }
    >
      <form id="admin-form" onSubmit={submit} className="flex flex-col gap-lg" noValidate>
        {banner && <ErrorBanner>{banner}</ErrorBanner>}
        <TextField label="Nombre completo" autoComplete="off" value={form.full_name} maxLength={160}
          onChange={set('full_name')} error={errors.full_name} data-autofocus />
        <TextField label="Usuario" autoComplete="off" value={form.username} maxLength={50} disabled={!!admin}
          onChange={set('username')} error={errors.username} className="font-mono text-mono-data"
          help={admin ? 'El usuario no se puede cambiar.' : 'Con este nombre inicia sesión. Sin espacios.'} />
        <div className="flex flex-col gap-xs">
          <SelectField label="Rol" value={form.role} onChange={set('role')} disabled={isSelf}
            options={[
              { value: 'ADMIN', label: ROLE_LABEL.ADMIN },
              { value: 'VIEWER', label: `${ROLE_LABEL.VIEWER} (solo lectura)` }
            ]} />
          {roleNote && <p className={`text-caption ${errors.role ? 'text-semantic-error' : 'text-ink-mute'}`}>{roleNote}</p>}
        </div>
        {!admin && (
          <PasswordField value={form.password} error={errors.password}
            onChange={(password) => {
              setForm((f) => ({ ...f, password }))
              setErrors((er) => ({ ...er, password: undefined }))
            }}
            help="Temporal: se le pedirá cambiarla en su primer acceso." />
        )}
        {showPin && (
          <TextField label={admin?.has_pin ? 'Nuevo PIN (opcional)' : 'PIN'} inputMode="numeric" autoComplete="off"
            type="password" value={form.pin} onChange={set('pin')} error={errors.pin} className="font-mono text-mono-data"
            help={admin?.has_pin ? 'Déjelo vacío para conservar el actual.' : 'De 4 a 6 dígitos; autoriza visitantes en la tablet.'} />
        )}
      </form>
    </Modal>
  )
}

function PasswordField({ value, error, help, onChange }: {
  value: string
  error?: string
  help: ReactNode
  onChange(v: string): void
}) {
  const id = useId()
  return (
    <FieldShell label="Contraseña temporal" htmlFor={id} error={error} help={help}>
      <div className="flex gap-sm">
        <input id={id} autoComplete="new-password" value={value} maxLength={200}
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-msg`}
          onChange={(e) => onChange(e.target.value)} className={`${inputClass(error)} font-mono text-mono-data`} />
        <Button icon={Wand2} onClick={() => onChange(temporaryPassword())}>
          Generar
        </Button>
      </div>
    </FieldShell>
  )
}

function SecretDialog({ kind, admin, onClose, onDone }: {
  kind: 'password' | 'pin'
  admin: Admin
  onClose(): void
  onDone(): void
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const isPin = kind === 'pin'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (isPin ? !PIN_RE.test(value) : value.length < 8) {
      setError(isPin ? 'De 4 a 6 dígitos.' : 'Mínimo 8 caracteres.')
      return
    }
    setBusy(true)
    try {
      await api.post(`/api/admins/${admin.id}/${isPin ? 'reset-pin' : 'reset-password'}`, isPin ? { pin: value } : { password: value })
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar.')
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isPin ? 'Cambiar PIN' : 'Restablecer contraseña'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="secret-form" variant="primary" icon={Save} busy={busy}>
            {isPin ? 'Guardar PIN' : 'Restablecer'}
          </Button>
        </>
      }
    >
      <form id="secret-form" onSubmit={submit} className="flex flex-col gap-lg" noValidate>
        <p className="text-body-md text-ink">
          <strong>{admin.full_name}</strong> <span className="font-mono text-mono-data text-ink-mute">({admin.username})</span>
        </p>
        {isPin ? (
          <TextField label="Nuevo PIN" inputMode="numeric" type="password" autoComplete="off" value={value}
            onChange={(e) => {
              setValue(e.target.value.replace(/\D/g, '').slice(0, 6))
              setError(null)
            }}
            error={error} className="font-mono text-mono-data" data-autofocus
            help="De 4 a 6 dígitos. No puede repetir el PIN de otro administrador." />
        ) : (
          <PasswordField value={value} error={error ?? undefined}
            onChange={(v) => {
              setValue(v)
              setError(null)
            }}
            help="Comuníquela al usuario: deberá cambiarla al entrar. Se cerrarán sus sesiones abiertas." />
        )}
      </form>
    </Modal>
  )
}

function DeactivateDialog({ admin, onClose, onDone }: { admin: Admin; onClose(): void; onDone(): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setBusy(true)
    try {
      await api.post(`/api/admins/${admin.id}/deactivate`)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo desactivar.')
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Desactivar usuario"
      onClose={onClose}
      accent="border-t-semantic-error"
      footer={
        <>
          <Button onClick={onClose} data-autofocus>
            Cancelar
          </Button>
          <Button variant="danger" icon={UserMinus} busy={busy} onClick={() => void confirm()}>
            Desactivar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md text-body-md text-ink">
        <p>
          <strong>{admin.full_name}</strong> <span className="font-mono text-mono-data text-ink-mute">({admin.username})</span>
        </p>
        <p className="text-ink-mute">
          Ya no podrá iniciar sesión{admin.role === 'ADMIN' ? ' ni autorizar visitantes con su PIN' : ''}. Sus sesiones
          abiertas se cierran de inmediato. Puede reactivarse después.
        </p>
        {error && <ErrorBanner>{error}</ErrorBanner>}
      </div>
    </Modal>
  )
}
