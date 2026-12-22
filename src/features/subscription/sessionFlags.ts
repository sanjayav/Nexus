/**
 * Per-tab flags for the trial notices (sessionStorage: they reset when the
 * tab closes, so a new session sees the banner and the read-only notice again).
 * Storage can be unavailable (privacy modes); every access degrades to "unset".
 */
const PREFIX = 'nexus.trial.'

export function readFlag(name: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + name)
  } catch {
    return null
  }
}

export function writeFlag(name: string, value: string): void {
  try {
    sessionStorage.setItem(PREFIX + name, value)
  } catch {
    /* storage unavailable: the notice simply shows again */
  }
}
