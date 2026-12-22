/**
 * Session storage — the ONLY module that reads or writes the session token
 * and the cached session user. Everything else asks this module:
 *
 *   getToken()            bearer token for the HTTP client (src/lib/http/client.ts)
 *   setToken(token)       after sign-in, SSO hand-off, MFA verify or a refresh
 *   readStoredUser()      instant first paint of the signed-in user (AuthProvider)
 *   writeStoredUser(u)    keep that snapshot in step with /api/auth/me
 *   endSession(reason)    clear both and tell subscribers (sign-out or expiry)
 *   onSessionEnd(cb)      AuthProvider + the query cache listen here
 *   tokenExpiresAt()      `exp` of the JWT, so the client can refresh before expiry
 *
 * The storage keys keep the historical `aeiforo_*` prefix: renaming them would
 * sign every existing user out on deploy. The product name is display-only.
 */

const TOKEN_KEY = 'aeiforo_token'
const USER_KEY = 'aeiforo_auth_user'

/**
 * Why the session ended: signed out here; signed out of every device (the
 * server revoked all sessions); or expired (401 after a failed refresh).
 */
export type SessionEndReason = 'signed_out' | 'signed_out_everywhere' | 'expired'
type SessionEndListener = (reason: SessionEndReason) => void

const listeners = new Set<SessionEndListener>()

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    // Storage can throw (privacy mode, sandboxed iframes): behave as signed out.
    return null
  }
}

export function getToken(): string | null {
  try {
    return storage()?.getItem(TOKEN_KEY) ?? null
  } catch {
    return null
  }
}

export function setToken(token: string): void {
  try {
    storage()?.setItem(TOKEN_KEY, token)
  } catch {
    /* storage full or blocked — the session lives for this page only */
  }
}

export function hasToken(): boolean {
  return getToken() !== null
}

/**
 * The cached session user snapshot (unvalidated JSON — the caller checks its
 * shape), or null when there is none or no token to go with it.
 */
export function readStoredUser(): unknown {
  const s = storage()
  if (!s) return null
  try {
    const raw = s.getItem(USER_KEY)
    if (!raw) return null
    if (!s.getItem(TOKEN_KEY)) {
      s.removeItem(USER_KEY)
      return null
    }
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

/**
 * True when the stored session is in the shared, read-only public demo — for
 * code outside React that must not even try a write (the language preference).
 */
export function isPublicDemoSession(): boolean {
  const u = readStoredUser()
  return typeof u === 'object' && u !== null && (u as { publicDemo?: unknown }).publicDemo === true
}

export function writeStoredUser(user: unknown): void {
  try {
    storage()?.setItem(USER_KEY, JSON.stringify(user))
  } catch {
    /* ignore */
  }
}

function clearStorage(): void {
  const s = storage()
  if (!s) return
  try {
    s.removeItem(TOKEN_KEY)
    s.removeItem(USER_KEY)
  } catch {
    /* ignore */
  }
}

/** Clear the token and cached user, then notify every subscriber once. */
export function endSession(reason: SessionEndReason): void {
  clearStorage()
  for (const l of [...listeners]) l(reason)
}

/** Subscribe to sign-out / expiry. Returns the unsubscribe function. */
export function onSessionEnd(listener: SessionEndListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Epoch milliseconds at which the token expires (`exp` claim), or null when unknown. */
export function tokenExpiresAt(token: string | null = getToken()): number | null {
  if (!token) return null
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const json = atob(
      part
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(part.length / 4) * 4, '='),
    )
    const exp = (JSON.parse(json) as { exp?: unknown }).exp
    return typeof exp === 'number' ? exp * 1000 : null
  } catch {
    return null
  }
}
