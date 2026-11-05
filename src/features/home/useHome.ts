import { useCallback, useEffect, useRef, useState } from 'react'
import { home as homeApi } from '../../lib/api'
import type { HomeResponse } from '../../../shared/home'

export interface HomeState {
  data: HomeResponse | null
  error: unknown
  loading: boolean
  reload: () => void
}

/** GET /api/dashboard/home. Keeps the last good payload on screen while reloading. */
export default function useHome(enabled = true): HomeState {
  const [data, setData] = useState<HomeResponse | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(enabled)
  const seq = useRef(0)

  const load = useCallback(() => {
    if (!enabled) return
    const mine = ++seq.current
    setLoading(true)
    setError(null)
    homeApi.get().then(
      d => { if (seq.current === mine) { setData(d); setLoading(false) } },
      e => { if (seq.current === mine) { setError(e instanceof Error ? e : new Error(String(e))); setLoading(false) } },
    )
  }, [enabled])

  useEffect(() => {
    load()
    return () => { seq.current++ }
  }, [load])

  return { data, error, loading, reload: load }
}
