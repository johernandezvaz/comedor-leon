import { addDaysIso, plantTodayIso } from '@comedor/shared'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { SHIFT_LABEL } from '../lib/labels'
import { useDebounced } from '../lib/useDebounced'
import { DateField } from './DateField'
import { Button, Card, SelectField, TextField } from './ui'

export interface RecordQuery {
  date_from: string
  date_to: string
  employee_number: string
  department: string
  shift_code: string
  type: string
}

export function monthStartIso(todayIso: string): string {
  return `${todayIso.slice(0, 8)}01`
}

export function useRecordFilters(initial: 'today' | 'month' = 'today') {
  const today = plantTodayIso()
  const [dateFrom, setDateFrom] = useState(initial === 'month' ? monthStartIso(today) : today)
  const [dateTo, setDateTo] = useState(today)
  const [number, setNumber] = useState('')
  const [department, setDepartment] = useState('')
  const [shift, setShift] = useState('')
  const [type, setType] = useState('')
  const debouncedNumber = useDebounced(number, 300)
  const rangeError = dateTo < dateFrom ? 'La fecha final es anterior a la inicial.' : null

  const query = useMemo<RecordQuery>(
    () => ({ date_from: dateFrom, date_to: dateTo, employee_number: debouncedNumber, department, shift_code: shift, type }),
    [dateFrom, dateTo, debouncedNumber, department, shift, type]
  )

  return {
    today,
    query,
    rangeError,
    values: { dateFrom, dateTo, number, department, shift, type },
    set: { setDateFrom, setDateTo, setNumber, setDepartment, setShift, setType },
    preset(kind: 'today' | 'week' | 'month30' | 'month') {
      setDateTo(today)
      if (kind === 'today') setDateFrom(today)
      if (kind === 'week') setDateFrom(addDaysIso(today, -6))
      if (kind === 'month30') setDateFrom(addDaysIso(today, -29))
      if (kind === 'month') setDateFrom(monthStartIso(today))
    }
  }
}

export type RecordFiltersState = ReturnType<typeof useRecordFilters>

export function RecordFiltersCard({ filters, error }: { filters: RecordFiltersState; error?: string | null }) {
  const { values, set } = filters
  const [departments, setDepartments] = useState<string[]>([])
  useEffect(() => {
    api.get<string[]>('/api/departments').then(setDepartments).catch(() => undefined)
  }, [])

  return (
    <Card>
      <div className="grid grid-cols-2 gap-lg md:grid-cols-3 admin-wide:grid-cols-6">
        <DateField label="Fecha inicial" value={values.dateFrom} onChange={set.setDateFrom} />
        <DateField label="Fecha final" value={values.dateTo} onChange={set.setDateTo} error={filters.rangeError ?? error} />
        <TextField label="Número de empleado" inputMode="numeric" value={values.number} placeholder="Todos"
          onChange={(e) => set.setNumber(e.target.value.replace(/\D/g, '').slice(0, 8))} className="font-mono text-mono-data" />
        <SelectField label="Departamento" value={values.department} onChange={(e) => set.setDepartment(e.target.value)}
          options={[{ value: '', label: 'Todos' }, ...departments.map((d) => ({ value: d, label: d }))]} />
        <SelectField label="Turno" value={values.shift} onChange={(e) => set.setShift(e.target.value)}
          options={[{ value: '', label: 'Todos' }, ...Object.entries(SHIFT_LABEL).map(([value, label]) => ({ value, label }))]} />
        <SelectField label="Tipo" value={values.type} onChange={(e) => set.setType(e.target.value)}
          options={[
            { value: '', label: 'Todos' },
            { value: 'EMPLOYEE', label: 'Empleados' },
            { value: 'VISITOR', label: 'Visitantes' }
          ]} />
      </div>
      <div className="mt-md flex flex-wrap gap-sm">
        <Button size="sm" variant="ghost" onClick={() => filters.preset('today')}>Hoy</Button>
        <Button size="sm" variant="ghost" onClick={() => filters.preset('week')}>Últimos 7 días</Button>
        <Button size="sm" variant="ghost" onClick={() => filters.preset('month30')}>Últimos 30 días</Button>
        <Button size="sm" variant="ghost" onClick={() => filters.preset('month')}>Este mes</Button>
      </div>
    </Card>
  )
}
