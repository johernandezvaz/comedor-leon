/**
 * Marco de administración: barra lateral marina de 248px (72px de iconos bajo 1280px)
 * y topbar blanca de 64px con título y acciones (DESIGN.md › Layout › Administración).
 */
import logoUrl from '@brand/safe-demo_logo-blc-Photoroom.png'
import type { LucideIcon } from 'lucide-react'
import { ClipboardList, FileBarChart, LayoutDashboard, LogOut, Settings, ShieldCheck, Tablet, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { ROLE_LABEL } from '../lib/labels'
import { navigate } from '../lib/router'
import { useSession } from '../lib/session'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  adminOnly?: boolean
}

export const NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/empleados', label: 'Empleados', icon: Users, adminOnly: true },
  { path: '/registros', label: 'Registros', icon: ClipboardList },
  { path: '/reportes', label: 'Reportes', icon: FileBarChart },
  { path: '/administradores', label: 'Administradores', icon: ShieldCheck, adminOnly: true },
  { path: '/dispositivos', label: 'Dispositivos', icon: Tablet, adminOnly: true },
  { path: '/ajustes', label: 'Ajustes', icon: Settings, adminOnly: true }
]

export function Sidebar({ current }: { current: string }) {
  const { me, logout, isAdmin } = useSession()
  return (
    <aside className="sticky top-0 flex h-screen w-sidebar-collapsed shrink-0 flex-col bg-primary p-md text-on-primary admin-wide:w-sidebar admin-wide:p-lg">
      <img src={logoUrl} alt="Safe Demo" className="mb-xxl w-full" />
      <nav className="flex flex-1 flex-col gap-xs text-body-strong" aria-label="Secciones">
        {NAV.filter((n) => !n.adminOnly || isAdmin).map((n) => {
          const active = n.path === current
          return (
            <a
              key={n.path}
              href={n.path}
              title={n.label}
              aria-current={active ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return
                e.preventDefault()
                navigate(n.path)
              }}
              className={`flex items-center justify-center gap-md rounded-xs px-md py-sm admin-wide:justify-start ${
                active ? 'bg-primary-deep text-on-primary' : 'text-on-primary-mute hover:bg-primary-raise hover:text-on-primary'
              }`}
            >
              <n.icon size={16} aria-hidden className="shrink-0" />
              <span className="hidden admin-wide:inline">{n.label}</span>
            </a>
          )
        })}
      </nav>
      {me && (
        <div className="border-t border-primary-raise pt-lg">
          <div className="hidden admin-wide:block">
            <p className="truncate text-body-strong">{me.full_name}</p>
            <p className="text-caption text-on-primary-mute">
              {me.username} · {ROLE_LABEL[me.role]}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Cerrar sesión"
            className="mt-md flex w-full items-center justify-center gap-md rounded-xs px-md py-sm text-body-strong text-on-primary-mute hover:bg-primary-raise hover:text-on-primary admin-wide:justify-start"
          >
            <LogOut size={16} aria-hidden className="shrink-0" />
            <span className="hidden admin-wide:inline">Cerrar sesión</span>
          </button>
        </div>
      )}
    </aside>
  )
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-20 flex h-topbar shrink-0 items-center justify-between gap-lg border-b border-hairline bg-canvas px-xxl">
        <h1 className="text-heading-md text-ink">{title}</h1>
        {actions && <div className="flex items-center gap-sm">{actions}</div>}
      </header>
      <main className="flex flex-1 flex-col gap-lg p-xxl">{children}</main>
    </div>
  )
}
