/**
 * Lógica de la pantalla del kiosko (pura, sin React) para poder probarla.
 *
 * Fases: captura → enviando → panel de estado (3 s éxito / 4 s error-advertencia) → captura.
 * El número de visitante abre el modal de visitante en lugar de un panel.
 */
import { appendDigit } from '@comedor/shared'
import type { ConnectionState, KioskSnapshot, RegisterResponse } from '../../../shared/ipc'

export const SUCCESS_MS = 3000
export const ERROR_MS = 4000
export const PRINT_WARNING = 'Ticket no impreso — avise al encargado'

export type PanelTone = 'success' | 'error' | 'warning'

export interface Panel {
  tone: PanelTone
  message: string
  detail: string | null
  note: string | null
  durationMs: number
}

export type Phase = 'capture' | 'submitting' | 'panel' | 'visitor'

export interface UiState {
  phase: Phase
  digits: string
  panel: Panel | null
}

export const initialUi: UiState = { phase: 'capture', digits: '', panel: null }

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'back' | 'clear'

export type Action =
  | { type: 'key'; key: KeypadKey }
  | { type: 'submit' }
  | { type: 'result'; response: RegisterResponse }
  | { type: 'visitorResult'; response: RegisterResponse }
  | { type: 'closeVisitor' }
  | { type: 'dismissPanel' }
  | { type: 'reset' }

export function applyKey(digits: string, key: KeypadKey): string {
  if (key === 'back') return digits.slice(0, -1)
  if (key === 'clear') return ''
  return appendDigit(digits, key)
}

/** Traduce la respuesta del registro a un panel (o null si abre el flujo de visitante). */
export function panelFor(response: RegisterResponse): Panel | null {
  if (response.kind === 'offline') {
    return { tone: 'warning', message: 'Sin conexión con el servidor', detail: 'Avise al encargado',
             note: null, durationMs: ERROR_MS }
  }
  if (response.kind === 'unauthorized') {
    return { tone: 'error', message: 'Tablet no autorizada', detail: 'Avise al encargado', note: null,
             durationMs: ERROR_MS }
  }
  const r = response.result
  if (r.outcome === 'VISITOR_REQUIRED') return null
  const tone: PanelTone = r.tone === 'success' ? 'success' : r.tone === 'warning' ? 'warning' : 'error'
  const printFailed = response.print !== null && !response.print.ok
  return {
    tone,
    message: r.message,
    detail: r.detail,
    note: printFailed ? PRINT_WARNING : null,
    // Si el ticket no salió, el aviso se deja un poco más para que el empleado lo lea.
    durationMs: tone === 'success' && !printFailed ? SUCCESS_MS : ERROR_MS
  }
}

export function reducer(state: UiState, action: Action): UiState {
  switch (action.type) {
    case 'key':
      return state.phase === 'capture' ? { ...state, digits: applyKey(state.digits, action.key) } : state
    case 'submit':
      return state.phase === 'capture' && state.digits ? { ...state, phase: 'submitting' } : state
    case 'result': {
      if (state.phase !== 'submitting') return state
      const panel = panelFor(action.response)
      if (panel === null) return { phase: 'visitor', digits: '', panel: null }
      return { phase: 'panel', digits: '', panel }
    }
    case 'visitorResult': {
      if (state.phase !== 'visitor') return state
      const panel = panelFor(action.response)
      return panel ? { phase: 'panel', digits: '', panel } : state
    }
    case 'closeVisitor':
      return state.phase === 'visitor' ? initialUi : state
    case 'dismissPanel':
      return state.phase === 'panel' ? initialUi : state
    case 'reset':
      return initialUi
  }
}

/** Qué pantalla mostrar según la conexión y el turno (las fases solo aplican en "ready"). */
export type Screen = 'unconfigured' | 'connecting' | 'offline' | 'unauthorized' | 'closed' | 'ready'

export function screenFor(snapshot: KioskSnapshot | null): Screen {
  if (!snapshot) return 'connecting'
  const c: ConnectionState = snapshot.connection
  if (c === 'unconfigured') return 'unconfigured'
  if (c === 'unauthorized') return 'unauthorized'
  if (c === 'offline') return 'offline'
  if (c === 'connecting' || !snapshot.state) return 'connecting'
  return snapshot.state.active_shift ? 'ready' : 'closed'
}

/** Tecla física → tecla del keypad (null = ignorar). */
export function keyFromKeyboard(key: string): KeypadKey | 'enter' | null {
  if (/^[0-9]$/.test(key)) return key as KeypadKey
  if (key === 'Backspace') return 'back'
  if (key === 'Escape' || key === 'Delete') return 'clear'
  if (key === 'Enter' || key === 'NumpadEnter') return 'enter'
  return null
}
