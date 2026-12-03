import type { Schemas } from './api'

export type JobStatus = Schemas['PrintJobOut']['status']

export interface JobState {
  id: number
  status: JobStatus
  error: string | null
}

export const JOB_LABEL: Record<JobStatus, string> = {
  PENDING: 'Pendiente',
  SENT: 'Imprimiendo…',
  PRINTED: 'Reimpreso',
  ERROR: 'Error'
}

export function isFinal(status: JobStatus): boolean {
  return status === 'PRINTED' || status === 'ERROR'
}

/** Aplica un evento print_job_* del SSE al mapa registro → último trabajo. */
export function applyJobEvent(jobs: Map<number, JobState>, data: Record<string, unknown>): Map<number, JobState> {
  const recordId = Number(data.record_id)
  const id = Number(data.id)
  const status = data.status as JobStatus | undefined
  if (!Number.isFinite(recordId) || !Number.isFinite(id) || !status) return jobs
  const current = jobs.get(recordId)
  // Solo se sigue el trabajo más reciente de cada registro.
  if (current && current.id > id) return jobs
  const next = new Map(jobs)
  next.set(recordId, { id, status, error: typeof data.error === 'string' ? data.error : null })
  return next
}
