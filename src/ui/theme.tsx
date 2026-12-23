import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react'

/**
 * Colour mode
 * ───────────
 *  • `colorMode` — the mode in force: 'light' | 'auto' | 'dark'.
 *    DARK IS THE DEFAULT. A visitor with no stored choice gets dark, whatever
 *    the operating system prefers. A stored choice is honoured: light, dark,
 *    or "auto" (follow the system), which the user must pick themselves.
 *  • Only an explicit choice is persisted (`setColorMode`); the default is
 *    never written, so changing the default later reaches everyone who has
 *    not chosen.
 *  • Applied to <html data-color-mode="…"> ('light' | 'dark'; auto resolves).
 *    `:root` holds the light tokens, `:root[data-color-mode='dark']` the dark
 *    ones. index.html sets the attribute before first paint with the same
 *    rule (keep the two in step).
 */

import {
  applyColorMode,
  readStoredColorMode,
  resolveColorMode,
  storeColorMode,
  type ColorMode,
  type ResolvedColorMode,
} from './colorMode'

export type { ColorMode, ResolvedColorMode } from './colorMode'

interface ThemeContextValue {
  colorMode: ColorMode
  resolvedColorMode: ResolvedColorMode
  setColorMode: (m: ColorMode) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [colorMode, setColorModeState] = useState<ColorMode>(readStoredColorMode)
  const [resolvedColorMode, setResolvedColorMode] = useState<ResolvedColorMode>(() =>
    resolveColorMode(readStoredColorMode()),
  )

  // Apply color mode + listen for OS preference changes when in 'auto'.
  useEffect(() => {
    const resolved = resolveColorMode(colorMode)
    setResolvedColorMode(resolved)
    applyColorMode(resolved)

    if (colorMode !== 'auto' || typeof window === 'undefined' || !window.matchMedia) {
      return
    }
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = (e: MediaQueryListEvent) => {
      const next: ResolvedColorMode = e.matches ? 'light' : 'dark'
      setResolvedColorMode(next)
      applyColorMode(next)
    }
    // Both modern and legacy listeners — older Safari uses addListener.
    if (media.addEventListener) media.addEventListener('change', onChange)
    else media.addListener(onChange)
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', onChange)
      else media.removeListener(onChange)
    }
  }, [colorMode])

  const setColorMode = useCallback((m: ColorMode) => {
    setColorModeState(m)
    storeColorMode(m)
  }, [])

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
