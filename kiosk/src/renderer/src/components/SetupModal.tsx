import { LogOut, Printer, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { PrinterInfo, PrinterMode, PublicConfig } from '../../../shared/ipc'

const MODES: { value: PrinterMode; label: string; help: string }[] = [
  { value: 'driver', label: 'Driver de Windows', help: 'Producción: imprime en silencio con el driver de la impresora.' },
  { value: 'pdf', label: 'PDF (pruebas)', help: 'Genera el ticket en PDF de 80 mm y lo abre. No usa impresora.' },
  { value: 'escpos', label: 'ESC/POS directo', help: 'No disponible en esta versión.' }
]

function Field({ label, help, error, children }: { label: string; help?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-xs">
      <span className="text-heading-sm text-ink">{label}</span>
      {children}
      {error ? <span className="text-caption text-semantic-error">{error}</span> : help ? <span className="text-caption text-ink-mute">{help}</span> : null}
    </label>
  )
}

const inputCls = 'rounded-sm border border-hairline bg-canvas px-md py-sm text-body-md text-ink focus:border-action'
const btn = 'inline-flex h-button-md items-center gap-sm rounded-md px-lg text-button-md disabled:opacity-50'

/** Configuración protegida de la tablet (Ctrl+Shift+A): primero credenciales de ADMIN contra el servidor. */
export function SetupModal({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<'auth' | 'config'>('auth')
  const [serverUrl, setServerUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [cfg, setCfg] = useState<PublicConfig | null>(null)
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [token, setToken] = useState('')
  const [printerName, setPrinterName] = useState('')
  const [mode, setMode] = useState<PrinterMode>('pdf')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  const verify = (): Promise<void> =>
    run(async () => {
      const r = await window.api.setup.verifyAdmin(serverUrl, username, password)
      setPassword('')
      if (!r.ok) {
        setError(r.error)
        return
      }
      const c = await window.api.setup.getConfig()
      setCfg(c)
      setPrinterName(c.printerName)
      setMode(c.printerMode)
      setPrinters(await window.api.setup.listPrinters())
      setStep('config')
    })

  const testPrint = (): Promise<void> =>
    run(async () => {
      const r = await window.api.setup.testPrint(printerName, mode)
      if (r.ok) setInfo('Ticket de prueba enviado.')
      else setError(r.error)
    })

  const save = (): Promise<void> =>
    run(async () => {
      const r = await window.api.setup.save({ token: token.trim() || null, printerName, printerMode: mode })
      if (!r.ok) {
        setError(r.error)
        return
      }
      await window.api.setup.lock()
      onClose()
    })

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-primary/50" role="dialog" aria-modal aria-labelledby="setup-title">
      <form
        className="flex w-modal-lg flex-col gap-xl rounded-lg bg-canvas p-xxl shadow-level-3"
        onSubmit={(e) => {
          e.preventDefault()
          void (step === 'auth' ? verify() : save())
        }}
      >
        <div className="flex items-center gap-sm">
          <ShieldCheck size={20} className="text-action" aria-hidden />
          <h2 id="setup-title" className="text-heading-md text-ink">Configuración de la tablet</h2>
        </div>

        {step === 'auth' ? (
          <>
            <p className="text-body-md text-ink-mute">Identifíquese con un usuario ADMIN del servidor del comedor.</p>
            <Field label="Servidor" help="Ejemplo: 192.168.1.10:8080">
              <input className={inputCls} value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} autoFocus required autoComplete="off" />
            </Field>
            <Field label="Usuario">
              <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="off" />
            </Field>
            <Field label="Contraseña" error={error}>
              <input type="password" className={`${inputCls} ${error ? 'border-semantic-error' : ''}`} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <div className="flex justify-end gap-md">
              <button type="button" className={`${btn} border border-hairline bg-canvas text-ink`} onClick={onClose}>Cancelar</button>
              <button type="submit" disabled={busy} className={`${btn} bg-action text-on-primary hover:bg-action-hover`}>
                {busy ? 'Verificando…' : 'Continuar'}
              </button>
            </div>
          </>
        ) : (
          <>
            <Field label="Servidor">
              <input className={`${inputCls} bg-canvas-soft font-mono`} value={cfg?.serverUrl ?? ''} readOnly />
            </Field>
            <Field
              label="Token del dispositivo"
              help={cfg?.hasToken ? 'Hay un token guardado; deje vacío para conservarlo.' : 'Créelo en la web: Ajustes › Dispositivos.'}
            >
              <input type="password" className={`${inputCls} font-mono`} value={token} onChange={(e) => setToken(e.target.value)} placeholder={cfg?.hasToken ? '•••••••• (guardado)' : 'cmd_…'} autoComplete="off" />
            </Field>
            <Field label="Impresora">
              <select className={inputCls} value={printerName} onChange={(e) => setPrinterName(e.target.value)}>
                <option value="">Predeterminada de Windows</option>
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>{p.displayName}</option>
                ))}
              </select>
            </Field>
            <fieldset className="flex flex-col gap-xs">
              <legend className="mb-xs text-heading-sm text-ink">Modo de impresión</legend>
              {MODES.map((m) => (
                <label key={m.value} className="flex items-start gap-sm text-body-md text-ink">
                  <input type="radio" name="mode" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} disabled={m.value === 'escpos'} className="mt-xs accent-action" />
                  <span>
                    <span className="text-body-strong">{m.label}</span>
                    <span className="block text-caption text-ink-mute">{m.help}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {error ? <p className="rounded-sm border-l-4 border-semantic-error bg-semantic-error-tint px-md py-sm text-body-md text-semantic-error">{error}</p> : null}
            {info ? <p className="rounded-sm border-l-4 border-semantic-success bg-semantic-success-tint px-md py-sm text-body-md text-semantic-success">{info}</p> : null}
            <div className="flex items-center gap-md">
              <button type="button" className={`${btn} bg-semantic-error text-on-primary`} onClick={() => void window.api.setup.quit()}>
                <LogOut size={16} aria-hidden /> Cerrar aplicación
              </button>
              <button type="button" disabled={busy} className={`${btn} ml-auto border border-hairline bg-canvas text-ink`} onClick={() => void testPrint()}>
                <Printer size={16} aria-hidden /> Imprimir ticket de prueba
              </button>
              <button type="button" className={`${btn} border border-hairline bg-canvas text-ink`} onClick={() => { void window.api.setup.lock(); onClose() }}>Cancelar</button>
              <button type="submit" disabled={busy} className={`${btn} bg-action text-on-primary hover:bg-action-hover`}>
                <Save size={16} aria-hidden /> {busy ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
