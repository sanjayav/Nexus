import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react'

/**
 * Colour mode
 * ───────────
 *  • `colorMode` — user color preference: 'light' | 'auto' | 'dark'
 *    Persisted as the user's intent. Resolved against OS preference when 'auto'.
 *    Applied to <html data-color-mode="…"> (only 'light' | 'dark' — auto resolves).
 *    The light overlay tokens live under `:root[data-color-mode='light']`; the
 *    dark overlay under `:root[data-color-mode='dark']`. The Sidebar reads from
 *    `--bg-inverse`, which stays dark on both modes (premium navigation chrome).
 */

export type ColorMode = 'light' | 'auto' | 'dark'
export type ResolvedColorMode = 'light' | 'dark'

const COLOR_MODE_STORAGE_KEY = 'aeiforo_color_mode'
const DEFAULT_COLOR_MODE: ColorMode = 'auto'

function readInitialColorMode(): ColorMode {
  if (typeof window === 'undefined') return DEFAULT_COLOR_MODE
  try {
    const stored = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'auto') return stored
  } catch {
    // ignore
  }
  return DEFAULT_COLOR_MODE
}

function resolveColorMode(mode: ColorMode): ResolvedColorMode {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

interface ThemeContextValue {
  colorMode: ColorMode
  resolvedColorMode: ResolvedColorMode
  setColorMode: (m: ColorMode) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [colorMode, setColorModeState] = useState<ColorMode>(readInitialColorMode)
  const [resolvedColorMode, setResolvedColorMode] = useState<ResolvedColorMode>(() =>
    resolveColorMode(readInitialColorMode()),
  )

  // Apply color mode + listen for OS preference changes when in 'auto'.
  useEffect(() => {
    const resolved = resolveColorMode(colorMode)
    setResolvedColorMode(resolved)
    document.documentElement.setAttribute('data-color-mode', resolved)
    try {
      window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, colorMode)
    } catch {
      // ignore
    }

    if (colorMode !== 'auto' || typeof window === 'undefined' || !window.matchMedia) {
      return
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => {
      const next: ResolvedColorMode = e.matches ? 'dark' : 'light'
      setResolvedColorMode(next)
      document.documentElement.setAttribute('data-color-mode', next)
    }
    // Both modern and legacy listeners — older Safari uses addListener.
    if (media.addEventListener) media.addEventListener('change', onChange)
    else media.addListener(onChange)
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', onChange)
      else media.removeListener(onChange)
    }
  }, [colorMode])

  const setColorMode = useCallback((m: ColorMode) => setColorModeState(m), [])

  return (
    <ThemeContext.Provider value={{ colorMode, resolvedColorMode, setColorMode }}>{children}</ThemeContext.Provider>
  )
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}

/** Convenience hook for components that only care about the color axis. */
export function useColorMode() {
  const { colorMode, resolvedColorMode, setColorMode } = useTheme()
  return { colorMode, resolvedColorMode, setColorMode }
}
