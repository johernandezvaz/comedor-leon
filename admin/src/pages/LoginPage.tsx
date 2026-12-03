import { CircleAlert, LogIn } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, ErrorBanner, TextField } from '../components/ui'
import { ApiError } from '../lib/api'
import { useSession } from '../lib/session'
import { AuthShell } from './AuthShell'

export function LoginPage() {
  const { login, notice } = useSession()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(username.trim(), password)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesión.')
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Administración del comedor" subtitle="Inicie sesión para continuar.">
      <form onSubmit={submit} className="flex flex-col gap-lg" noValidate>
        {(error ?? notice) && (
          <ErrorBanner>
            <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
            {error ?? notice}
          </ErrorBanner>
        )}
        <TextField label="Usuario" autoComplete="username" value={username} autoFocus
          onChange={(e) => setUsername(e.target.value)} required />
        <TextField label="Contraseña" type="password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} required />
        <Button type="submit" variant="primary" icon={LogIn} busy={busy} disabled={!username.trim() || !password}
          className="mt-sm w-full">
          Iniciar sesión
        </Button>
      </form>
    </AuthShell>
  )
}
