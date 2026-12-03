import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, UNAUTHORIZED_EVENT, type Schemas } from './api'
import { closeServerEvents } from './useServerEvents'

type Me = Schemas['MeOut']

interface SessionValue {
  me: Me | null
  /** Mensaje para la pantalla de login (p. ej. sesión expirada). */
  notice: string | null
  login(username: string, password: string): Promise<void>
  logout(): Promise<void>
  setMe(me: Me): void
  isAdmin: boolean
}

const SessionContext = createContext<SessionValue | null>(null)

type State = { status: 'loading' } | { status: 'ready'; me: Me | null; notice: string | null }

export function SessionProvider({ children }: { children: (state: 'loading' | 'ready') => ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let alive = true
    api
      .get<Me>('/api/auth/me', { quiet401: true })
      .then((me) => alive && setState({ status: 'ready', me, notice: null }))
      .catch((err: unknown) => {
        if (!alive) return
        const notice = err instanceof ApiError && err.status === 0 ? err.message : null
        setState({ status: 'ready', me: null, notice })
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const onUnauthorized = () => {
      closeServerEvents()
      setState((s) =>
        s.status === 'ready' && s.me
          ? { status: 'ready', me: null, notice: 'Su sesión expiró por inactividad. Inicie sesión de nuevo.' }
          : s
      )
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const me = await api.post<Me>('/api/auth/login', { username, password }, { quiet401: true })
    setState({ status: 'ready', me, notice: null })
  }, [])

  const logout = useCallback(async () => {
    closeServerEvents()
    try {
      await api.post('/api/auth/logout', undefined, { quiet401: true })
    } finally {
      setState({ status: 'ready', me: null, notice: null })
    }
  }, [])

  const setMe = useCallback((me: Me) => setState({ status: 'ready', me, notice: null }), [])

  const value = useMemo<SessionValue>(() => {
    const me = state.status === 'ready' ? state.me : null
    return {
      me,
      notice: state.status === 'ready' ? state.notice : null,
      login,
      logout,
      setMe,
      isAdmin: me?.role === 'ADMIN'
    }
  }, [state, login, logout, setMe])

  return <SessionContext.Provider value={value}>{children(state.status)}</SessionContext.Provider>
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession fuera de SessionProvider')
  return ctx
}
