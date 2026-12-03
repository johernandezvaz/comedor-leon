/** Cliente SSE mínimo sobre fetch (EventSource no permite la cabecera Authorization). */
import { HttpError, OfflineError } from './http'

export interface SseMessage {
  event: string
  data: string
}

/** Parser incremental de text/event-stream. Ignora comentarios (": ping") y campos desconocidos. */
export class SseParser {
  private buffer = ''
  private event = ''
  private data: string[] = []

  push(chunk: string): SseMessage[] {
    this.buffer += chunk
    const out: SseMessage[] = []
    let idx: number
    while ((idx = this.buffer.search(/\r\n|\r|\n/)) >= 0) {
      const line = this.buffer.slice(0, idx)
      const sepLen = this.buffer.startsWith('\r\n', idx) ? 2 : 1
      this.buffer = this.buffer.slice(idx + sepLen)
      if (line === '') {
        if (this.data.length > 0 || this.event) {
          out.push({ event: this.event || 'message', data: this.data.join('\n') })
        }
        this.event = ''
        this.data = []
        continue
      }
      if (line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon < 0 ? line : line.slice(0, colon)
      let value = colon < 0 ? '' : line.slice(colon + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'event') this.event = value
      else if (field === 'data') this.data.push(value)
    }
    return out
  }
}

/** Abre el stream y entrega cada mensaje hasta que se cierre o se aborte. */
export async function streamSse(
  url: string,
  token: string,
  onMessage: (m: SseMessage) => void,
  signal: AbortSignal
): Promise<void> {
  let res: Response
  try {
    res = await fetch(url, {
      headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
      signal
    })
  } catch (e) {
    if (signal.aborted) return
    throw new OfflineError(String(e))
  }
  if (res.status === 401) throw new HttpError(401, 'Dispositivo no autorizado')
  if (!res.ok || !res.body) throw new OfflineError(`SSE ${res.status}`)

  const parser = new SseParser()
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      for (const msg of parser.push(decoder.decode(value, { stream: true }))) onMessage(msg)
    }
  } catch (e) {
    if (signal.aborted) return
    throw new OfflineError(String(e))
  } finally {
    reader.releaseLock()
  }
}
