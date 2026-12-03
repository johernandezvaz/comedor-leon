import type { Schemas } from '@comedor/api-types'

export type { Schemas }

export const MUST_CHANGE = 'MUST_CHANGE_CREDENTIALS'

export const UNAUTHORIZED_EVENT = 'comedor:unauthorized'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly field: string | null = null
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type Query = Record<string, string | number | boolean | null | undefined>

export interface RequestOptions {
  query?: Query
  body?: unknown
  form?: FormData
  quiet401?: boolean
  signal?: AbortSignal
}

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '') continue
    params.set(k, String(v))
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

export function errorFromBody(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object' && 'detail' in body) {
    const { detail, field } = body as { detail: unknown; field?: unknown }
    if (typeof detail === 'string') {
      return new ApiError(detail, status, typeof field === 'string' ? field : null)
    }

    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { loc?: unknown[]; msg?: string }
      const loc = Array.isArray(first.loc) ? first.loc : []
      const fieldName = loc.length > 0 ? String(loc[loc.length - 1]) : null
      return new ApiError('Revise los datos capturados.', status, fieldName)
    }
  }
  if (status === 0) return new ApiError('No hay conexión con el servidor.', 0)
  if (status >= 500) return new ApiError('Error del servidor. Intente de nuevo.', status)
  return new ApiError('No se pudo completar la operación.', status)
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
  let body: BodyInit | undefined
  if (opts.form) {
    body = opts.form
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: opts.signal
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError('No hay conexión con el servidor.', 0)
  }
  const isJson = res.headers.get('content-type')?.includes('application/json') ?? false
  const data: unknown = isJson ? await res.json().catch(() => null) : null
  if (!res.ok) {
    const error = errorFromBody(res.status, data)
    if (res.status === 401 && !opts.quiet401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
    throw error
  }
  return data as T
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { form })
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim())
    } catch {
      
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1]?.trim() || fallback
}

export async function download(path: string, query: Query, fallbackName: string): Promise<string> {
  let res: Response
  try {
    res = await fetch(buildUrl(path, query), { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
  } catch {
    throw new ApiError('No hay conexión con el servidor.', 0)
  }
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null)
    if (res.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
    throw errorFromBody(res.status, data)
  }
  const name = filenameFromDisposition(res.headers.get('content-disposition'), fallbackName)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return name
}
