/**
 * Suscripción al SSE del servidor (/api/events). Un solo EventSource por pestaña,
 * compartido por las páginas; EventSource reconecta solo.
 */
import { useEffect, useRef, useState } from 'react'
import { UNAUTHORIZED_EVENT } from './api'

export type ServerEventName =
  | 'hello'
  | 'record_created'
  | 'record_printed'
  | 'print_job_created'
  | 'print_job_updated'
  | 'device_revoked'
  | 'settings_changed'

type Listener = (name: ServerEventName, data: Record<string, unknown>) => void
type StatusListener = (live: boolean) => void

const NAMES: ServerEventName[] = [
  'hello',
  'record_created',
  'record_printed',
  'print_job_created',
  'print_job_updated',
  'device_revoked',
  'settings_changed'
]

const listeners = new Set<Listener>()
const statusListeners = new Set<StatusListener>()
let source: EventSource | null = null
let live = false

function setLive(value: boolean): void {
  live = value
  statusListeners.forEach((l) => l(value))
}

function open(): void {
  if (source) return
  const es = new EventSource('/api/events')
  source = es
  for (const name of NAMES) {
    es.addEventListener(name, (ev) => {
      let data: Record<string, unknown> = {}
      try {
        data = JSON.parse((ev as MessageEvent<string>).data) as Record<string, unknown>
      } catch {
        /* evento sin datos */
      }
      if (name === 'hello') setLive(true)
      listeners.forEach((l) => l(name, data))
    })
  }
  es.addEventListener('unauthorized', () => {
    close()
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
  })
  es.onerror = () => {
    setLive(false)
    // Si el servidor rechazó la conexión (401), EventSource no reintenta: se cierra.
    if (es.readyState === EventSource.CLOSED) {
      source = null
      window.setTimeout(() => {
        if (listeners.size > 0) open()
      }, 5000)
    }
  }
}

function close(): void {
  source?.close()
  source = null
  setLive(false)
}

/** Llama a `onEvent` con cada evento; devuelve si la conexión en vivo está activa. */
export function useServerEvents(onEvent: Listener): boolean {
  const ref = useRef(onEvent)
  ref.current = onEvent
  const [isLive, setIsLive] = useState(live)
  useEffect(() => {
    const l: Listener = (n, d) => ref.current(n, d)
    listeners.add(l)
    statusListeners.add(setIsLive)
    open()
    setIsLive(live)
    return () => {
      listeners.delete(l)
      statusListeners.delete(setIsLive)
      if (listeners.size === 0) close()
    }
  }, [])
  return isLive
}

/** Cierra el stream (al cerrar sesión). */
export function closeServerEvents(): void {
  close()
}
