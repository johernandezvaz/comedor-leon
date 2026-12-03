import { describe, expect, it } from 'vitest'
import { SseParser } from './sse'

describe('parser SSE', () => {
  it('eventos con nombre, datos y pings', () => {
    const p = new SseParser()
    expect(p.push(': ping\r\n\r\nevent: print_job\r\ndata: {"id":7}\r\n\r\n')).toEqual([
      { event: 'print_job', data: '{"id":7}' }
    ])
  })
  it('mensajes partidos entre chunks', () => {
    const p = new SseParser()
    expect(p.push('event: hel')).toEqual([])
    expect(p.push('lo\ndata: {"device_id"')).toEqual([])
    expect(p.push(':1}\n\nevent: state_changed\ndata: {}\n\n')).toEqual([
      { event: 'hello', data: '{"device_id":1}' },
      { event: 'state_changed', data: '{}' }
    ])
  })
  it('data multilínea y evento por defecto', () => {
    expect(new SseParser().push('data: a\ndata: b\n\n')).toEqual([{ event: 'message', data: 'a\nb' }])
  })
})
