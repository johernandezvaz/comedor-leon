/** Componentes base de administración (DESIGN.md › Components). Solo tokens del preset. */
import type { LucideIcon } from 'lucide-react'
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react'
import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes
} from 'react'
import { paginationLabel } from '../lib/labels'

// --- Botones -----------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-action text-on-primary hover:bg-action-hover active:bg-action-press',
  secondary: 'border border-hairline bg-canvas text-ink hover:bg-canvas-soft',
  danger: 'bg-semantic-error text-on-primary hover:opacity-90',
  ghost: 'text-action hover:bg-action-tint'
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  icon?: LucideIcon
  busy?: boolean
  size?: 'md' | 'sm'
}

export function Button({ variant = 'secondary', icon: Icon, busy, size = 'md', className = '', children, disabled, ...rest }: ButtonProps) {
  const sizing = size === 'md' ? 'h-button-md px-lg' : 'h-huge px-md'
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      className={`inline-flex shrink-0 items-center justify-center gap-sm whitespace-nowrap rounded-md text-button-md transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${sizing} ${VARIANT[variant]} ${className}`}
    >
      {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  )
}

// --- Campos ------------------------------------------------------------------

interface FieldShellProps {
  label: string
  htmlFor: string
  help?: ReactNode
  error?: string | null
  children: ReactNode
  className?: string
}

export function FieldShell({ label, htmlFor, help, error, children, className = '' }: FieldShellProps) {
  return (
    <div className={`flex flex-col gap-xs ${className}`}>
      <label htmlFor={htmlFor} className="text-heading-sm text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-msg`} className="text-caption text-semantic-error">
          {error}
        </p>
      ) : (
        help && (
          <p id={`${htmlFor}-msg`} className="text-caption text-ink-mute">
            {help}
          </p>
        )
      )}
    </div>
  )
}

const INPUT =
  'h-button-md w-full rounded-sm border bg-canvas px-md text-body-md text-ink placeholder:text-ink-faint disabled:bg-canvas-soft disabled:text-ink-mute'

export function inputClass(error?: string | null): string {
  return `${INPUT} ${error ? 'border-semantic-error' : 'border-hairline focus:border-action'}`
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  help?: ReactNode
  error?: string | null
  shellClassName?: string
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, help, error, shellClassName, className = '', ...rest },
  ref
) {
  const id = useId()
  return (
    <FieldShell label={label} htmlFor={id} help={help} error={error} className={shellClassName}>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || help ? `${id}-msg` : undefined}
        className={`${inputClass(error)} ${className}`}
        {...rest}
      />
    </FieldShell>
  )
})

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string
  options: { value: string; label: string }[]
  shellClassName?: string
}

export function SelectField({ label, options, shellClassName, className = '', ...rest }: SelectFieldProps) {
  const id = useId()
  return (
    <FieldShell label={label} htmlFor={id} className={shellClassName}>
      <select id={id} className={`${inputClass()} pr-huge ${className}`} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  )
}

// --- Tarjetas y tablas --------------------------------------------------------

export function Card({ title, actions, children, className = '', flush }: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** Sin padding interno (para tablas). */
  flush?: boolean
}) {
  return (
    <section className={`rounded-lg border border-hairline bg-canvas ${className}`}>
      {(title || actions) && (
        <header className="flex min-h-topbar items-center justify-between gap-lg border-b border-hairline px-xl">
          {title && <h2 className="text-heading-sm text-ink">{title}</h2>}
          {actions && <div className="flex items-center gap-sm">{actions}</div>}
        </header>
      )}
      <div className={flush ? '' : 'p-xl'}>{children}</div>
    </section>
  )
}

export const TH = 'sticky top-0 z-10 h-table-row bg-canvas-soft px-md text-left text-micro-cap uppercase text-ink-mute'
/** Celda que puede partir el texto en varias líneas (p. ej. mensajes de error). */
export const TD_WRAP = 'h-table-row px-md text-table-cell text-ink'
export const TD = `${TD_WRAP} whitespace-nowrap`
export const TR = 'border-b border-hairline last:border-b-0 hover:bg-canvas-soft'

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-md py-huge text-center text-body-md text-ink-mute">
        {children}
      </td>
    </tr>
  )
}

export function Pagination({ offset, count, total, limit, onChange }: {
  offset: number
  count: number
  total: number
  limit: number
  onChange(offset: number): void
}) {
  return (
    <footer className="flex items-center justify-between gap-lg border-t border-hairline px-xl py-md">
      <p className="text-caption text-ink-mute">{paginationLabel(offset, count, total)}</p>
      <div className="flex gap-sm">
        <Button size="sm" icon={ChevronLeft} disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          Anterior
        </Button>
        <Button size="sm" disabled={offset + count >= total} onClick={() => onChange(offset + limit)}>
          Siguiente
          <ChevronRight size={16} aria-hidden />
        </Button>
      </div>
    </footer>
  )
}

// --- Indicadores -------------------------------------------------------------

export function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`inline-block size-printer-dot shrink-0 rounded-pill ${className}`} />
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-sm text-body-md text-ink-mute" role="status">
      <LoaderCircle size={16} className="animate-spin" aria-hidden /> {label}
    </span>
  )
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-sm rounded-sm border border-semantic-error bg-semantic-error-tint px-md py-sm text-body-md text-semantic-error">
      {children}
    </div>
  )
}
