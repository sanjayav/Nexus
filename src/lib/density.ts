import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

/**
 * Density preference — a user-level toggle for table row height. It is only a
 * `data-density="…"` attribute on `<html>`; the rules live in CSS
 * (`.data-table` in index.css), so components stay unaware:
 *
 *   compact (default)  36 px rows
 *   comfortable        44 px rows
 *
 * A choice the user made in Settings → Language & display is stored and wins
 * over the default; nothing is written until they choose.
 */
export type Density = 'comfortable' | 'compact'

const STORAGE_KEY = 'aeiforo_density'
export const DEFAULT_DENSITY: Density = 'compact'

type DensityContextValue = {
  density: Density
  setDensity: (d: Density) => void
}

const Ctx = createContext<DensityContextValue | null>(null)

export function DensityProvider({ children }: { children: ReactNode }) {
  const [density, setDensityState] = useState<Density>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored === 'compact' || stored === 'comfortable') return stored
    } catch {
      /* ignore — localStorage unavailable */
    }
    return DEFAULT_DENSITY
  })

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-density', density)
    }
  }, [density])

  const setDensity = useCallback((next: Density) => {
    setDensityState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* ignore — localStorage unavailable */
    }
  }, [])

  const value = useMemo(() => ({ density, setDensity }), [density, setDensity])
  return createElement(Ctx.Provider, { value }, children)
}

export function useDensity(): DensityContextValue {
  const c = useContext(Ctx)
  if (!c) throw new Error('useDensity must be used inside a DensityProvider')
  return c
}
