import type { Schemas } from './api'

export type ShiftCode = Schemas['ShiftOut']['code']

export const SHIFT_LABEL: Record<ShiftCode, string> = {
  DESAYUNO: 'Desayuno',
  COMIDA: 'Comida',
  CENA: 'Cena'
}

export const SHIFT_TEXT_CLASS: Record<ShiftCode, string> = {
  DESAYUNO: 'text-shift-desayuno',
  COMIDA: 'text-shift-comida',
  CENA: 'text-shift-cena'
}

export const SHIFT_BG_CLASS: Record<ShiftCode, string> = {
  DESAYUNO: 'bg-shift-desayuno',
  COMIDA: 'bg-shift-comida',
  CENA: 'bg-shift-cena'
}

export const ROLE_LABEL: Record<Schemas['MeOut']['role'], string> = {
  ADMIN: 'Administrador',
  VIEWER: 'Consulta'
}

/** "Mostrando 1–50 de 1,284" (DESIGN.md › Tablas). */
export function paginationLabel(offset: number, count: number, total: number): string {
  const fmt = new Intl.NumberFormat('es-MX')
  if (total === 0 || count === 0) return 'Sin resultados'
  return `Mostrando ${fmt.format(offset + 1)}–${fmt.format(offset + count)} de ${fmt.format(total)}`
}

export function plural(n: number, one: string, many: string): string {
  return `${new Intl.NumberFormat('es-MX').format(n)} ${n === 1 ? one : many}`
}
