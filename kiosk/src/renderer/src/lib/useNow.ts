import { useEffect, useState } from 'react'

export function useNow(offsetMs = 0): Date {
  const [now, setNow] = useState(() => new Date(Date.now() + offsetMs))
  useEffect(() => {
    let timer: number
    const tick = (): void => {
      const t = Date.now() + offsetMs
      setNow(new Date(t))
      timer = window.setTimeout(tick, 1000 - (t % 1000))
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [offsetMs])
  return now
}
