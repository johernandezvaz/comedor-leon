/** Estado de los indicadores de la barra superior (punto + texto; nunca solo color). */
import type { ConnectionState, PrinterStatus } from '../../../shared/ipc'

export type Tone = 'success' | 'warning' | 'error' | 'idle'

export interface Indicator {
  tone: Tone
  label: string
}

export const TONE_DOT_CLASS: Record<Tone, string> = {
  success: 'bg-semantic-success',
  warning: 'bg-semantic-warning',
  error: 'bg-semantic-error',
  idle: 'bg-on-primary-mute'
}

export function connectionIndicator(state: ConnectionState): Indicator {
  switch (state) {
    case 'online':
      return { tone: 'success', label: 'Conectado' }
    case 'connecting':
      return { tone: 'warning', label: 'Conectando…' }
    case 'offline':
      return { tone: 'error', label: 'Sin conexión' }
    case 'unauthorized':
      return { tone: 'error', label: 'No autorizado' }
    case 'unconfigured':
      return { tone: 'idle', label: 'Sin configurar' }
  }
}

export function printerIndicator(p: PrinterStatus): Indicator {
  switch (p.state) {
    case 'ready':
      return { tone: 'success', label: 'Impresora lista' }
    case 'error':
      return { tone: 'warning', label: 'Impresora sin respuesta' }
    case 'unknown':
      return { tone: 'idle', label: 'Impresora —' }
  }
}
