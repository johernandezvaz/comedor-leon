import { describe, expect, it } from 'vitest'
import { validateCredentials } from '../pages/ChangeCredentialsPage'
import { buildUrl, errorFromBody } from './api'
import { finalSummary, rowsToApply, summaryText, type ImportRow } from './importRows'
import { paginationLabel } from './labels'
import { applyJobEvent, isFinal, type JobState } from './printJobs'

describe('cliente del API', () => {
  it('omite filtros vacíos en la URL', () => {
    expect(buildUrl('/api/employees', { q: '', department: 'Calidad', status: undefined, offset: 0 })).toBe(
      '/api/employees?department=Calidad&offset=0'
    )
    expect(buildUrl('/api/x')).toBe('/api/x')
  })
  it('lee errores de negocio con campo', () => {
    const e = errorFromBody(422, { detail: 'Ya existe un empleado con ese número.', field: 'employee_number' })
    expect([e.message, e.status, e.field]).toEqual(['Ya existe un empleado con ese número.', 422, 'employee_number'])
  })
  it('traduce errores de validación de Pydantic', () => {
    const e = errorFromBody(422, { detail: [{ loc: ['body', 'new_password'], msg: 'too short' }] })
    expect([e.message, e.field]).toEqual(['Revise los datos capturados.', 'new_password'])
  })
  it('mensajes genéricos en español', () => {
    expect(errorFromBody(500, null).message).toBe('Error del servidor. Intente de nuevo.')
    expect(errorFromBody(0, null).message).toBe('No hay conexión con el servidor.')
  })
})

describe('paginación', () => {
  it('formato es-MX', () => {
    expect(paginationLabel(0, 50, 1284)).toBe('Mostrando 1–50 de 1,284')
    expect(paginationLabel(1250, 34, 1284)).toBe('Mostrando 1,251–1,284 de 1,284')
    expect(paginationLabel(0, 0, 0)).toBe('Sin resultados')
  })
})

describe('importación', () => {
  const row = (n: number, action: ImportRow['action']): ImportRow => ({
    row: n, employee_number: String(n), full_name: 'X', department: 'Y', action, errors: []
  })
  it('resumen N nuevos / N actualizados / N con error', () => {
    expect(summaryText({ new: 3, update: 1, unchanged: 0, error: 2 })).toBe('3 nuevos / 1 actualizado / 2 con error')
    expect(summaryText({ new: 1, update: 0, unchanged: 5, error: 0 })).toBe(
      '1 nuevo / 0 actualizados / 0 con error / 5 sin cambios'
    )
  })
  it('el resumen final cuenta los errores de todo el archivo', () => {
    const preview = {
      rows: [row(2, 'NEW'), row(3, 'UNCHANGED'), row(4, 'ERROR'), row(5, 'UPDATE'), row(7, 'ERROR')],
      summary: { new: 1, update: 1, unchanged: 1, error: 2 }
    }
    // Al confirmar, la fila 5 ya no era válida (cambió la BD entre vista previa y confirmación).
    const result = { summary: { new: 1, update: 0, unchanged: 0, error: 1 }, errors: [row(5, 'ERROR')] }
    expect(finalSummary(preview, result)).toEqual({
      summary: { new: 1, update: 0, unchanged: 1, error: 3 },
      errorRows: [4, 5, 7]
    })
  })
  it('solo envía filas que cambian algo', () => {
    const out = rowsToApply([row(2, 'NEW'), row(3, 'UNCHANGED'), row(4, 'UPDATE'), row(5, 'ERROR')])
    expect(out.map((r) => r.row)).toEqual([2, 4])
    expect(Object.keys(out[0] ?? {})).toEqual(['row', 'employee_number', 'full_name', 'department'])
  })
})

describe('reimpresión', () => {
  it('sigue el último trabajo de cada registro', () => {
    let jobs = new Map<number, JobState>()
    jobs = applyJobEvent(jobs, { id: 5, record_id: 10, status: 'PENDING', error: null })
    jobs = applyJobEvent(jobs, { id: 5, record_id: 10, status: 'SENT', error: null })
    expect(jobs.get(10)?.status).toBe('SENT')
    // Un evento atrasado de un trabajo anterior no pisa el actual.
    const same = applyJobEvent(jobs, { id: 4, record_id: 10, status: 'ERROR', error: 'x' })
    expect(same).toBe(jobs)
    jobs = applyJobEvent(jobs, { id: 5, record_id: 10, status: 'ERROR', error: 'Sin papel' })
    expect(jobs.get(10)).toEqual({ id: 5, status: 'ERROR', error: 'Sin papel' })
    expect(isFinal('ERROR') && isFinal('PRINTED') && !isFinal('SENT')).toBe(true)
  })
  it('ignora eventos incompletos', () => {
    const jobs = new Map<number, JobState>()
    expect(applyJobEvent(jobs, { id: 1 })).toBe(jobs)
  })
})

describe('cambio de credenciales', () => {
  const base = { password: 'nueva1234', confirm: 'nueva1234', pin: '2468', pinConfirm: '2468', needsPin: true }
  it('acepta datos válidos', () => expect(validateCredentials(base)).toEqual({}))
  it('valida contraseña, confirmación y PIN', () => {
    expect(validateCredentials({ ...base, password: 'corta', confirm: 'corta' }).password).toBeDefined()
    expect(validateCredentials({ ...base, confirm: 'otra12345' }).confirm).toBeDefined()
    expect(validateCredentials({ ...base, pin: '12' }).pin).toBeDefined()
    expect(validateCredentials({ ...base, pinConfirm: '1357' }).pinConfirm).toBeDefined()
    expect(validateCredentials({ ...base, pin: '', pinConfirm: '', needsPin: false })).toEqual({})
  })
})
