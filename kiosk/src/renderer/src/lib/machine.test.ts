import { describe, expect, it } from 'vitest'
import type { KioskSnapshot, Registration, RegisterResponse } from '../../../shared/ipc'
import {
  ERROR_MS, initialUi, keyFromKeyboard, panelFor, PRINT_WARNING, reducer, screenFor, SUCCESS_MS, type UiState
} from './machine'

function reg(outcome: Registration['outcome'], tone: Registration['tone'], message: string, detail: string | null = null): Registration {
  return { outcome, tone, message, detail, ticket: null, attempts_left: null, locked_seconds: null }
}
const result = (r: Registration, print: { ok: boolean; error: string | null } | null = null): RegisterResponse => ({
  kind: 'result', result: r, print
})

describe('captura', () => {
  it('teclas y límite de 8 dígitos', () => {
    let s: UiState = initialUi
    for (const k of ['1', '2', '3'] as const) s = reducer(s, { type: 'key', key: k })
    expect(s.digits).toBe('123')
    s = reducer(s, { type: 'key', key: 'back' })
    expect(s.digits).toBe('12')
    s = reducer(s, { type: 'key', key: 'clear' })
    expect(s.digits).toBe('')
    for (let i = 0; i < 10; i++) s = reducer(s, { type: 'key', key: '9' })
    expect(s.digits).toBe('99999999')
  })

  it('no envía vacío ni dos veces', () => {
    expect(reducer(initialUi, { type: 'submit' }).phase).toBe('capture')
    const s = reducer({ ...initialUi, digits: '1' }, { type: 'submit' })
    expect(s.phase).toBe('submitting')
    expect(reducer(s, { type: 'key', key: '2' }).digits).toBe('1') // ignora teclas mientras envía
  })

  it('teclado físico y lector', () => {
    expect(keyFromKeyboard('7')).toBe('7')
    expect(keyFromKeyboard('Enter')).toBe('enter')
    expect(keyFromKeyboard('NumpadEnter')).toBe('enter')
    expect(keyFromKeyboard('Backspace')).toBe('back')
    expect(keyFromKeyboard('Escape')).toBe('clear')
    expect(keyFromKeyboard('a')).toBeNull()
  })
})

describe('panel de estado', () => {
  it('éxito 3 s, error y advertencia 4 s', () => {
    expect(panelFor(result(reg('SUCCESS', 'success', '¡Buen provecho!'), { ok: true, error: null }))).toMatchObject({
      tone: 'success', durationMs: SUCCESS_MS, note: null
    })
    expect(panelFor(result(reg('NOT_FOUND', 'error', 'Acceso denegado', 'Empleado no registrado.')))).toMatchObject({
      tone: 'error', durationMs: ERROR_MS, detail: 'Empleado no registrado.'
    })
    expect(panelFor(result(reg('DUPLICATE', 'warning', 'Ya cuenta con un registro para este turno')))).toMatchObject({
      tone: 'warning', durationMs: ERROR_MS
    })
  })

  it('impresión fallida: éxito con aviso para el encargado', () => {
    const p = panelFor(result(reg('SUCCESS', 'success', '¡Buen provecho!'), { ok: false, error: 'Sin papel' }))
    expect(p).toMatchObject({ tone: 'success', note: PRINT_WARNING, durationMs: ERROR_MS })
  })

  it('sin conexión → panel ámbar', () => {
    expect(panelFor({ kind: 'offline' })).toMatchObject({ tone: 'warning', message: 'Sin conexión con el servidor' })
  })

  it('número de visitante abre el modal', () => {
    let s = reducer({ ...initialUi, digits: '9999' }, { type: 'submit' })
    s = reducer(s, { type: 'result', response: result(reg('VISITOR_REQUIRED', 'info', 'Registro de visitante')) })
    expect(s).toEqual({ phase: 'visitor', digits: '', panel: null })
    s = reducer(s, { type: 'visitorResult', response: result(reg('WRONG_PIN', 'error', 'Clave incorrecta')) })
    expect(s.phase).toBe('panel')
    expect(s.panel?.message).toBe('Clave incorrecta')
    expect(reducer(s, { type: 'dismissPanel' })).toEqual(initialUi)
  })
})

describe('pantalla según conexión y turno', () => {
  const base: KioskSnapshot = { connection: 'online', printer: { state: 'ready', detail: null }, state: null, serverOffsetMs: 0 }
  const shift = { code: 'COMIDA', label: 'Comida', start_time: '12:00:00', end_time: '15:00:00', enabled: true } as const
  const state = {
    device_id: 1, device_name: 'T1', server_time: '', time_zone: 'America/Mexico_City', company_title: 'C',
    shifts: [shift], active_shift: shift, next_shift: null, visitor_locked_seconds: 0
  }
  it.each([
    [{ ...base, connection: 'unconfigured' as const }, 'unconfigured'],
    [{ ...base, connection: 'offline' as const, state }, 'offline'],
    [{ ...base, connection: 'unauthorized' as const }, 'unauthorized'],
    [{ ...base, connection: 'connecting' as const }, 'connecting'],
    [{ ...base, state }, 'ready'],
    [{ ...base, state: { ...state, active_shift: null } }, 'closed']
  ])('%#', (snap, screen) => expect(screenFor(snap)).toBe(screen))
})
