/**
 * Colour-mode rule, without React: what is stored, what the default is, and
 * how a mode resolves to light or dark. `theme.tsx` wraps it in a provider;
 * the inline script in index.html applies the same rule before first paint.
 */

export type ColorMode = 'light' | 'auto' | 'dark'
export type ResolvedColorMode = 'light' | 'dark'

export const COLOR_MODE_STORAGE_KEY = 'aeiforo_color_mode'
export const DEFAULT_COLOR_MODE: ColorMode = 'dark'

/**
 * Stored values: 'light', 'dark', and 'system' for an explicit "follow the
 * system". Earlier builds wrote 'auto' on every first visit without the user
 * choosing anything, so a stored 'auto' is not a choice and reads as unset.
 */
const STORED: Record<string, ColorMode> = { light: 'light', dark: 'dark', system: 'auto' }
const TO_STORED: Record<ColorMode, string> = { light: 'light', dark: 'dark', auto: 'system' }

/** The stored choice, or the default (dark) when the user has not chosen. */
export function readStoredColorMode(): ColorMode {
  if (typeof window === 'undefined') return DEFAULT_COLOR_MODE
  try {
    const stored = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)
    if (stored && Object.prototype.hasOwnProperty.call(STORED, stored)) return STORED[stored] ?? DEFAULT_COLOR_MODE
  } catch {
    // Storage blocked (private mode, policy): fall through to the default.
  }
  return DEFAULT_COLOR_MODE
}

/** Browser chrome colour per mode (= --bg-app). */
const THEME_COLOR: Record<ResolvedColorMode, string> = { light: '#f7f6f3', dark: '#0b0d0c' }

export function applyColorMode(resolved: ResolvedColorMode) {
  document.documentElement.setAttribute('data-color-mode', resolved)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[resolved])
}

export function resolveColorMode(mode: ColorMode): ResolvedColorMode {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark'
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

/** Remember an explicit choice. The default is never written. */
export function storeColorMode(mode: ColorMode): void {
  try {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, TO_STORED[mode])
  } catch {
    // Storage blocked: the choice still holds for this page view.
  }
}
