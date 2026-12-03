/** Toasts: esquina inferior derecha, franja semántica de 4px, sombra nivel 2, 4 s (DESIGN.md › Toasts). */
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

export type ToastTone = 'success' | 'error' | 'info'

interface Toast {
  id: number
  tone: ToastTone
  title: string
  detail?: string
}

type Push = (tone: ToastTone, title: string, detail?: string) => void

const ToastContext = createContext<Push | null>(null)

const STRIPE: Record<ToastTone, string> = {
  success: 'border-l-semantic-success',
  error: 'border-l-semantic-error',
  info: 'border-l-action'
}
const ICON_CLASS: Record<ToastTone, string> = {
  success: 'text-semantic-success',
  error: 'text-semantic-error',
  info: 'text-action'
}
const ICONS = { success: CircleCheck, error: CircleAlert, info: Info }

export const TOAST_MS = 4000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const push = useCallback<Push>(
    (tone, title, detail) => {
      const id = next.current++
      setToasts((t) => [...t.slice(-3), { id, tone, title, detail }])
      window.setTimeout(() => dismiss(id), TOAST_MS)
    },
    [dismiss]
  )

  const value = useMemo(() => push, [push])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-xxl right-xxl z-50 flex w-modal-sm max-w-full flex-col gap-sm">
        {toasts.map((t) => {
          const Icon = ICONS[t.tone]
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start gap-md rounded-lg border border-l-4 border-hairline bg-canvas p-lg shadow-level-2 ${STRIPE[t.tone]}`}
            >
              <Icon size={18} className={`mt-px shrink-0 ${ICON_CLASS[t.tone]}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-body-strong text-ink">{t.title}</p>
                {t.detail && <p className="mt-xs text-caption text-ink-mute">{t.detail}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="rounded-sm p-xs text-ink-faint hover:text-ink"
                aria-label="Cerrar aviso"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): Push {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast fuera de ToastProvider')
  return ctx
}
