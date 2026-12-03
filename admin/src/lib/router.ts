/**
 * Router mínimo sobre history.pushState (el servidor devuelve index.html para cualquier ruta).
 * Suficiente para 7 páginas sin agregar dependencias.
 */
import { useEffect, useState } from 'react'

const NAVIGATE_EVENT = 'comedor:navigate'

export function navigate(path: string): void {
  if (path === window.location.pathname) return
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

export function usePathname(): string {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const update = () => setPath(window.location.pathname)
    window.addEventListener('popstate', update)
    window.addEventListener(NAVIGATE_EVENT, update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener(NAVIGATE_EVENT, update)
    }
  }, [])
  return path
}
