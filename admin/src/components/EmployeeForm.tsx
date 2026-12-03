import { CircleCheck, Save } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, type Schemas } from '../lib/api'
import { useDebounced } from '../lib/useDebounced'
import { Modal } from './Modal'
import { Button, ErrorBanner, TextField } from './ui'

type Employee = Schemas['EmployeeOut']
type Check = Schemas['NumberCheckOut']

interface Props {
  employee: Employee | null
  departments: string[]
  onClose(): void
  onSaved(emp: Employee, created: boolean): void
}

type Field = 'employee_number' | 'full_name' | 'department'

export function EmployeeForm({ employee, departments, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    employee_number: employee?.employee_number ?? '',
    full_name: employee?.full_name ?? '',
    department: employee?.department ?? ''
  })
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [check, setCheck] = useState<Check | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const number = useDebounced(form.employee_number, 300)

  // Validación del número en tiempo real (el servidor vuelve a validar al guardar).
  useEffect(() => {
    setCheck(null)
    if (!number || (employee && number === employee.employee_number)) return
    const ctrl = new AbortController()
    api
      .get<Check>('/api/employees/check-number', {
        query: { number, exclude_id: employee?.id },
        signal: ctrl.signal
      })
      .then(setCheck)
      .catch(() => undefined)
    return () => ctrl.abort()
  }, [number, employee])

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = key === 'employee_number' ? e.target.value.replace(/\D/g, '').slice(0, 8) : e.target.value
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((er) => ({ ...er, [key]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBanner(null)
    const found: Partial<Record<Field, string>> = {}
    if (!form.employee_number) found.employee_number = 'Capture el número.'
    if (!form.full_name.trim()) found.full_name = 'Capture el nombre.'
    if (!form.department.trim()) found.department = 'Capture el departamento.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      const saved = employee
        ? await api.put<Employee>(`/api/employees/${employee.id}`, form)
        : await api.post<Employee>('/api/employees', form)
      onSaved(saved, !employee)
    } catch (err) {
      if (err instanceof ApiError && err.field && ['employee_number', 'full_name', 'department'].includes(err.field)) {
        setErrors({ [err.field]: err.message })
      } else {
        setBanner(err instanceof ApiError ? err.message : 'No se pudo guardar.')
      }
      setBusy(false)
    }
  }

  const numberError = errors.employee_number ?? (check && !check.available ? check.message : null)
  const numberHelp =
    check?.available && check.normalized ? (
      <span className="inline-flex items-center gap-xs text-semantic-success">
        <CircleCheck size={12} aria-hidden /> Disponible
        {check.normalized !== form.employee_number && ` · se guardará como ${check.normalized}`}
      </span>
    ) : (
      'Solo dígitos, máximo 8. Los ceros a la izquierda se ignoran.'
    )

  return (
    <Modal
      title={employee ? 'Editar empleado' : 'Nuevo empleado'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="employee-form" variant="primary" icon={Save} busy={busy}>
            {employee ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </>
      }
    >
      <form id="employee-form" onSubmit={submit} className="flex flex-col gap-lg" noValidate>
        {banner && <ErrorBanner>{banner}</ErrorBanner>}
        <TextField label="Número de empleado" inputMode="numeric" autoComplete="off" value={form.employee_number}
          onChange={set('employee_number')} error={numberError} help={numberHelp} className="font-mono text-mono-data"
          data-autofocus />
        <TextField label="Nombre completo" autoComplete="off" value={form.full_name} maxLength={160}
          onChange={set('full_name')} error={errors.full_name} />
        <TextField label="Departamento" autoComplete="off" value={form.department} maxLength={100}
          list="departments-list" onChange={set('department')} error={errors.department}
          help="Elija uno existente o escriba uno nuevo." />
        <datalist id="departments-list">
          {departments.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
      </form>
    </Modal>
  )
}
