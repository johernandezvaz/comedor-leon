/** Modal: 480–640px, overlay marino al 50 %, sombra nivel 3, acciones a la derecha. */
import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ModalProps {
  title: ReactNode
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'lg'
  /** Franja superior de color (p. ej. border-t-semantic-error para confirmaciones de baja). */
  accent?: string
}

export function Modal({ title, onClose, children, footer, size = 'sm', accent }: ModalProps) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const root = panel.current
    const first =
      root?.querySelector<HTMLElement>('[data-autofocus]') ??
      root?.querySelector<HTMLElement>('input, select, textarea') ??
      root?.querySelector<HTMLElement>('footer button')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
      if (e.key === 'Tab' && panel.current) {
        // Mantiene el foco dentro del modal.
        const items = panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex="0"]'
        )
        const list = Array.from(items)
        const firstEl = list[0]
        const lastEl = list[list.length - 1]
        if (!firstEl || !lastEl) return
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault()
          lastEl.focus()
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault()
          firstEl.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-primary/50 p-xxl" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex max-h-full w-full flex-col overflow-hidden rounded-lg bg-canvas shadow-level-3 ${size === 'lg' ? 'max-w-modal-lg' : 'max-w-modal-sm'} ${accent ? `border-t-4 ${accent}` : ''}`}
      >
        <header className="flex items-center justify-between gap-lg px-xxl pb-md pt-xxl">
          <h2 id={titleId} className="text-heading-md text-ink">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="rounded-sm p-xs text-ink-faint hover:text-ink" aria-label="Cerrar">
            <X size={18} aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-xxl pb-xxl">{children}</div>
        {footer && <footer className="flex justify-end gap-sm border-t border-hairline bg-canvas-soft px-xxl py-lg">{footer}</footer>}
      </div>
    </div>,
    document.body
  )
}
