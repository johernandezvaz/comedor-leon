import { CircleAlert, FileUp, Pencil, RotateCcw, UserMinus, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { EmployeeStatus } from '../components/Badges'
import { EmployeeForm } from '../components/EmployeeForm'
import { ImportDialog } from '../components/ImportDialog'
import { Page } from '../components/Layout'
import { Modal } from '../components/Modal'
import { Button, Card, EmptyRow, ErrorBanner, Pagination, SelectField, Spinner, TD, TextField, TH, TR } from '../components/ui'
import { api, ApiError, type Schemas } from '../lib/api'
import { useToast } from '../lib/toast'
import { useDebounced } from '../lib/useDebounced'

type Employee = Schemas['EmployeeOut']
type PageData = Schemas['EmployeePageOut']

const LIMIT = 50

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; employee: Employee }
  | { kind: 'deactivate'; employee: Employee }
  | { kind: 'import' }
  | null

export function EmployeesPage() {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [department, setDepartment] = useState('')
  const [status, setStatus] = useState('ACTIVE')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<PageData | null>(null)
  const [departments, setDepartments] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const query = useDebounced(q.trim(), 250)

  const loadDepartments = useCallback(() => {
    api.get<string[]>('/api/departments').then(setDepartments).catch(() => undefined)
  }, [])

  const load = useCallback(async () => {
    try {
      const page = await api.get<PageData>('/api/employees', {
        query: { q: query, department, status, limit: LIMIT, offset }
      })
      setData(page)
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar la lista.')
    }
  }, [query, department, status, offset])

  useEffect(() => void load(), [load])
  useEffect(loadDepartments, [loadDepartments])
  // Al cambiar filtros se vuelve a la primera página.
  useEffect(() => setOffset(0), [query, department, status])

  const reactivate = async (emp: Employee) => {
    setBusyId(emp.id)
    try {
      await api.post(`/api/employees/${emp.id}/activate`)
      toast('success', 'Empleado reactivado', `${emp.employee_number} · ${emp.full_name}`)
      await load()
    } catch (err) {
      toast('error', 'No se pudo reactivar', err instanceof ApiError ? err.message : undefined)
    } finally {
      setBusyId(null)
    }
  }

  const afterSave = async (message: string, detail: string) => {
    setDialog(null)
    toast('success', message, detail)
    loadDepartments()
    await load()
  }

  return (
    <Page
      title="Empleados"
      actions={
        <>
          <Button icon={FileUp} onClick={() => setDialog({ kind: 'import' })}>
            Importar
          </Button>
          <Button variant="primary" icon={UserPlus} onClick={() => setDialog({ kind: 'create' })}>
            Nuevo empleado
          </Button>
        </>
      }
    >
      <Card>
        <div className="grid grid-cols-1 gap-lg md:grid-cols-4">
          <TextField label="Buscar" placeholder="Número o nombre" value={q} onChange={(e) => setQ(e.target.value)}
            type="search" shellClassName="md:col-span-2" />
          <SelectField label="Departamento" value={department} onChange={(e) => setDepartment(e.target.value)}
            options={[{ value: '', label: 'Todos' }, ...departments.map((d) => ({ value: d, label: d }))]} />
          <SelectField label="Estatus" value={status} onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: 'ACTIVE', label: 'Activos' },
              { value: 'INACTIVE', label: 'Inactivos' },
              { value: '', label: 'Todos' }
            ]} />
        </div>
      </Card>

      {error && (
        <ErrorBanner>
          <CircleAlert size={16} className="mt-px shrink-0" aria-hidden />
          {error}
        </ErrorBanner>
      )}

      <Card flush>
        {!data ? (
          <div className="p-xl">{!error && <Spinner />}</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${TH} w-32 text-right`}>Número</th>
                    <th className={TH}>Nombre</th>
                    <th className={TH}>Departamento</th>
                    <th className={TH}>Estatus</th>
                    <th className={`${TH} text-right`}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 && (
                    <EmptyRow colSpan={5}>
                      {query || department || status ? 'Ningún empleado coincide con los filtros.' : 'Aún no hay empleados.'}
                    </EmptyRow>
                  )}
                  {data.items.map((emp) => (
                    <tr key={emp.id} className={TR}>
                      <td className={`${TD} text-right font-mono text-mono-data`}>{emp.employee_number}</td>
                      <td className={TD}>{emp.full_name}</td>
                      <td className={`${TD} text-ink-mute`}>{emp.department}</td>
                      <td className={TD}>
                        <EmployeeStatus status={emp.status} />
                      </td>
                      <td className={`${TD} text-right`}>
                        <div className="inline-flex gap-xs">
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ kind: 'edit', employee: emp })}>
                            Editar
                          </Button>
                          {emp.status === 'ACTIVE' ? (
                            <Button size="sm" variant="ghost" icon={UserMinus} className="text-semantic-error hover:bg-semantic-error-tint"
                              onClick={() => setDialog({ kind: 'deactivate', employee: emp })}>
                              Dar de baja
                            </Button>
                          ) : (
                            <Button size="sm" variant="ghost" icon={RotateCcw} busy={busyId === emp.id} onClick={() => void reactivate(emp)}>
                              Reactivar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination offset={offset} count={data.items.length} total={data.total} limit={LIMIT} onChange={setOffset} />
          </>
        )}
      </Card>

      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <EmployeeForm
          employee={dialog.kind === 'edit' ? dialog.employee : null}
          departments={departments}
          onClose={() => setDialog(null)}
          onSaved={(emp, created) =>
            void afterSave(created ? 'Empleado dado de alta' : 'Cambios guardados', `${emp.employee_number} · ${emp.full_name}`)
          }
        />
      )}
      {dialog?.kind === 'deactivate' && (
        <DeactivateDialog
          employee={dialog.employee}
          onClose={() => setDialog(null)}
          onDone={() => void afterSave('Empleado dado de baja', `${dialog.employee.employee_number} · ${dialog.employee.full_name}`)}
        />
      )}
      {dialog?.kind === 'import' && (
        <ImportDialog
          onClose={() => setDialog(null)}
          onImported={() => {
            loadDepartments()
            void load()
          }}
        />
      )}
    </Page>
  )
}

function DeactivateDialog({ employee, onClose, onDone }: { employee: Employee; onClose(): void; onDone(): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setBusy(true)
    try {
      await api.post(`/api/employees/${employee.id}/deactivate`)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo dar de baja.')
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Dar de baja"
      onClose={onClose}
      accent="border-t-semantic-error"
      footer={
        <>
          <Button onClick={onClose} data-autofocus>
            Cancelar
          </Button>
          <Button variant="danger" icon={UserMinus} busy={busy} onClick={() => void confirm()}>
            Dar de baja
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md text-body-md text-ink">
        <p>
          <span className="font-mono text-mono-data">{employee.employee_number}</span> · <strong>{employee.full_name}</strong>
        </p>
        <p className="text-ink-mute">
          Ya no podrá registrarse en el comedor. Su historial se conserva y puede reactivarse en cualquier momento.
        </p>
        {error && <ErrorBanner>{error}</ErrorBanner>}
      </div>
    </Modal>
  )
}
