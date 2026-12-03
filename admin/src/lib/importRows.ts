import type { Schemas } from './api'

export type ImportRow = Schemas['ImportRowOut']
export type ImportSummary = Schemas['ImportSummaryOut']

export const ACTION_LABEL: Record<ImportRow['action'], string> = {
  NEW: 'Nuevo',
  UPDATE: 'Actualizar',
  UNCHANGED: 'Sin cambios',
  ERROR: 'Con error'
}

/** "3 nuevos / 1 actualizado / 2 con error" (+ sin cambios si hay). */
export function summaryText(s: ImportSummary): string {
  const fmt = (n: number) => new Intl.NumberFormat('es-MX').format(n)
  const parts = [
    `${fmt(s.new)} ${s.new === 1 ? 'nuevo' : 'nuevos'}`,
    `${fmt(s.update)} ${s.update === 1 ? 'actualizado' : 'actualizados'}`,
    `${fmt(s.error)} con error`
  ]
  if (s.unchanged > 0) parts.push(`${fmt(s.unchanged)} sin cambios`)
  return parts.join(' / ')
}

/** Filas que se envían a confirmar: solo las que cambian algo. */
export function rowsToApply(rows: ImportRow[]): Schemas['ImportRowIn'][] {
  return rows
    .filter((r) => r.action === 'NEW' || r.action === 'UPDATE')
    .map(({ row, employee_number, full_name, department }) => ({ row, employee_number, full_name, department }))
}

/**
 * Resumen final del archivo completo: a la confirmación solo viajan las filas que cambian,
 * así que los errores y "sin cambios" de la vista previa se suman a lo que respondió el servidor.
 */
export function finalSummary(
  preview: { rows: ImportRow[]; summary: ImportSummary },
  result: { summary: ImportSummary; errors: ImportRow[] }
): { summary: ImportSummary; errorRows: number[] } {
  const errorRows = [
    ...preview.rows.filter((r) => r.action === 'ERROR').map((r) => r.row),
    ...result.errors.map((r) => r.row)
  ].sort((a, b) => a - b)
  return {
    summary: {
      new: result.summary.new,
      update: result.summary.update,
      unchanged: preview.summary.unchanged + result.summary.unchanged,
      error: errorRows.length
    },
    errorRows
  }
}
