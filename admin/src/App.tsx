import { useEffect } from 'react'
import { NAV, Sidebar } from './components/Layout'
import { Spinner } from './components/ui'
import { navigate, usePathname } from './lib/router'
import { SessionProvider, useSession } from './lib/session'
import { ToastProvider } from './lib/toast'
import { AdminsPage } from './pages/AdminsPage'
import { ChangeCredentialsPage } from './pages/ChangeCredentialsPage'
import { DashboardPage } from './pages/DashboardPage'
import { DevicesPage } from './pages/DevicesPage'
import { EmployeesPage } from './pages/EmployeesPage'
import { LoginPage } from './pages/LoginPage'
import { RecordsPage } from './pages/RecordsPage'
import { ReportsPage } from './pages/ReportsPage'
import { SettingsPage } from './pages/SettingsPage'

const PAGES: Record<string, () => JSX.Element> = {
  '/': DashboardPage,
  '/empleados': EmployeesPage,
  '/registros': RecordsPage,
  '/reportes': ReportsPage,
  '/administradores': AdminsPage,
  '/dispositivos': DevicesPage,
  '/ajustes': SettingsPage
}

function Shell() {
  const { me, isAdmin } = useSession()
  const path = usePathname()
  const item = NAV.find((n) => n.path === path)
  const allowed = item && (!item.adminOnly || isAdmin)

  useEffect(() => {
    
    if (me && !me.must_change_credentials && !allowed) navigate('/')
  }, [me, allowed])

  useEffect(() => {
    document.title = item ? `${item.label} · Comedor` : 'Comedor — Administración'
  }, [item])

  if (!me) return <LoginPage />
  if (me.must_change_credentials) return <ChangeCredentialsPage />
  const Current = (allowed && PAGES[path]) || DashboardPage
  return (
    <div className="flex min-h-screen bg-canvas-steel">
      <Sidebar current={allowed ? path : '/'} />
      <Current key={path} />
    </div>
  )
}

export function App() {
  return (
    <ToastProvider>
      <SessionProvider>
        {(status) =>
          status === 'loading' ? (
            <div className="flex min-h-screen items-center justify-center bg-canvas-steel">
              <Spinner />
            </div>
          ) : (
            <Shell />
          )
        }
      </SessionProvider>
    </ToastProvider>
  )
}
