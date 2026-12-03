import { CircleAlert, KeyRound, LogOut } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, ErrorBanner, TextField } from '../components/ui'
import { api, ApiError, type Schemas } from '../lib/api'
import { useSession } from '../lib/session'
import { useToast } from '../lib/toast'
import { AuthShell } from './AuthShell'

type Errors = Partial<Record<'current' | 'password' | 'confirm' | 'pin' | 'pinConfirm', string>>

export function validateCredentials(v: {
  password: string
  confirm: string
  pin: string
  pinConfirm: string
  needsPin: boolean
}): Errors {
  const e: Errors = {}
  if (v.password.length < 8) e.password = 'Mínimo 8 caracteres.'
  else if (v.confirm !== v.password) e.confirm = 'Las contraseñas no coinciden.'
  if (v.needsPin) {
    if (!/^[0-9]{4,6}$/.test(v.pin)) e.pin = 'De 4 a 6 dígitos.'
    else if (v.pinConfirm !== v.pin) e.pinConfirm = 'Los PIN no coinciden.'
  }
  return e
}

export function ChangeCredentialsPage() {
  const { me, setMe, logout } = useSession()
  const toast = useToast()
  const needsPin = me?.role === 'ADMIN'
  const [form, setForm] = useState({ current: '', password: '', confirm: '', pin: '', pinConfirm: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [banner, setBanner] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = key === 'pin' || key === 'pinConfirm' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value
    setForm((f) => ({ ...f, [key]: value }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBanner(null)
    const found = validateCredentials({ ...form, needsPin })
    if (!form.current) found.current = 'Capture su contraseña actual.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      const updated = await api.post<Schemas['MeOut']>('/api/auth/change-credentials', {
        current_password: form.current,
        new_password: form.password,
        new_pin: needsPin ? form.pin : null
      })
      toast('success', 'Credenciales actualizadas')
      setMe(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) setErrors({ current: err.message })
        else if (err.field === 'new_pin' || err.field === 'pin') setErrors({ pin: err.message })
        else if (err.field === 'new_password') setErrors({ password: 'Mínimo 8 caracteres.' })
        else setBanner(err.message)
      } else setBanner('No se pudo guardar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Cambie sus credenciales"
      subtitle={needsPin ? 'Antes de continuar, defina una contraseña nueva y su PIN para autorizar visitantes.' : 'Antes de continuar, defina una contraseña nueva.'}
    >
      <form onSubmit={submit} className="flex flex-col gap-lg" noValidate>
        {banner && (
          <ErrorBanner>
            <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
            {banner}
          </ErrorBanner>
        )}
        <TextField label="Contraseña actual" type="password" autoComplete="current-password" autoFocus
          value={form.current} onChange={set('current')} error={errors.current} />
        <TextField label="Contraseña nueva" type="password" autoComplete="new-password" help="Mínimo 8 caracteres."
          value={form.password} onChange={set('password')} error={errors.password} />
        <TextField label="Confirmar contraseña" type="password" autoComplete="new-password"
          value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
        {needsPin && (
          <div className="grid grid-cols-2 gap-lg">
            <TextField label="PIN nuevo" type="password" inputMode="numeric" autoComplete="off"
              help="De 4 a 6 dígitos." value={form.pin} onChange={set('pin')} error={errors.pin}
              className="font-mono" />
            <TextField label="Confirmar PIN" type="password" inputMode="numeric" autoComplete="off"
              value={form.pinConfirm} onChange={set('pinConfirm')} error={errors.pinConfirm} className="font-mono" />
          </div>
        )}
        <div className="mt-sm flex justify-between gap-sm">
          <Button variant="ghost" icon={LogOut} onClick={() => void logout()}>
            Cerrar sesión
          </Button>
          <Button type="submit" variant="primary" icon={KeyRound} busy={busy}>
            Guardar y continuar
          </Button>
        </div>
      </form>
    </AuthShell>
  )
}
