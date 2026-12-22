import { useEffect, useState } from 'react'

/** Whole seconds until `until` (epoch ms), ticking once a second; 0 when past or null. */
export function useCountdown(until: number | null): number {
  const left = () => (until == null ? 0 : Math.max(0, Math.ceil((until - Date.now()) / 1000)))
  const [seconds, setSeconds] = useState(left)
  useEffect(() => {
    setSeconds(left())
    if (until == null) return
    const id = window.setInterval(() => {
      const s = left()
      setSeconds(s)
      if (s <= 0) window.clearInterval(id)
    }, 1000)
    return () => window.clearInterval(id)
    // `left` closes over `until` only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until])
  return seconds
}

/** 75 → "1:15". */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
