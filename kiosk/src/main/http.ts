/** Cliente HTTP hacia el servidor del comedor (solo desde main). */

export class OfflineError extends Error {
  constructor(message = 'Sin conexión con el servidor') {
    super(message)
    this.name = 'OfflineError'
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

/** Puerto del servidor del comedor cuando solo se captura la IP. */
export const DEFAULT_SERVER_PORT = '4563'

/**
 * "192.168.1.10" → "http://192.168.1.10:4563"; "192.168.1.10:9000" → "http://192.168.1.10:9000".
 * Solo http/https, sin ruta ni query. Lanza Error con mensaje en español si no es válida.
 */
export function normalizeServerUrl(input: string): string {
  const raw = input.trim()
  if (!raw) throw new Error('Capture la dirección del servidor.')
  const hasScheme = /^[a-z]+:\/\//i.test(raw)
  const withScheme = hasScheme ? raw : `http://${raw}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    throw new Error('Dirección del servidor inválida.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('La dirección debe ser http:// o https://')
  if (url.username || url.password) throw new Error('La dirección no debe incluir usuario ni contraseña.')
  // Con http:// o https:// explícito se respeta el puerto estándar (p. ej. detrás de un proxy).
  if (!hasScheme && !url.port) url.port = DEFAULT_SERVER_PORT
  return url.origin
}

export interface RequestOptions {
  method?: 'GET' | 'POST'
  token?: string | null
  body?: unknown
  timeoutMs?: number
}

export async function apiRequest<T>(baseUrl: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  let res: Response
  try {
    res = await fetch(new URL(path, baseUrl), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000)
    })
  } catch {
    throw new OfflineError()
  }
  // Proxy/servidor caído o reiniciando: se trata como sin conexión.
  if (res.status === 502 || res.status === 503 || res.status === 504) throw new OfflineError()
  if (!res.ok) {
    let detail = `Error ${res.status}`
    try {
      const body = (await res.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // cuerpo no JSON
    }
    throw new HttpError(res.status, detail)
  }
  return (await res.json()) as T
}
