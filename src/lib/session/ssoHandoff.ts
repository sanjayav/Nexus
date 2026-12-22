/**
 * Enterprise SSO hand-off (shared/contracts/auth.ts → SSO_CODE_PARAM).
 *
 * The WorkOS callback redirects to `/?sso_code=<one-time code>` and sets an
 * HttpOnly binding cookie on /api/auth/sso. The SPA:
 *   1. takes the code out of the address bar at once (history / referrers
 *      never keep it) — `captureSsoCode()`, called during the first render;
 *   2. POSTs it to SSO_EXCHANGE_PATH same-origin, so the cookie goes along —
 *      `exchangeSsoCode()`;
 *   3. starts the session from the answer exactly like a password sign-in.
 * A refused exchange sends the visitor to /login?sso=<reason> (see
 * `ssoFailureReason`), where the sign-in page shows a localised notice.
 */
import { SSO_CODE_PARAM } from '../../../shared/contracts/auth'
import { auth } from '../api/auth'
import { errorCode } from '../http/client'

/** Query value on /login that names why an SSO hand-off failed. */
export const SSO_FAILURE_PARAM = 'sso'
export type SsoFailureReason = 'invalid' | 'deactivated' | 'suspended' | 'failed'

let captured: string | null = null
let scanned = false

/**
 * Reads the one-time code from the current URL once, strips it (replaceState,
 * keeping every other parameter and the hash) and keeps it for `claimSsoCode`.
 * Safe to call on every render: later calls only report whether a code waits.
 */
export function captureSsoCode(loc: Location = window.location, history: History = window.history): boolean {
  if (!scanned) {
    scanned = true
    const search = new URLSearchParams(loc.search)
    const code = search.get(SSO_CODE_PARAM)
    if (code) {
      captured = code
      search.delete(SSO_CODE_PARAM)
      const rest = search.toString()
      history.replaceState(history.state, '', loc.pathname + (rest ? `?${rest}` : '') + loc.hash)
    }
  }
  return captured !== null
}

/** Hands the captured code to exactly one caller (StrictMode effects run twice). */
export function claimSsoCode(): string | null {
  const code = captured
  captured = null
  return code
}

/** Test hook: forget what was captured so the next `captureSsoCode` scans again. */
export function resetSsoHandoff(): void {
  captured = null
  scanned = false
}

/** Maps a refused exchange onto the notice the sign-in page shows. */
export function ssoFailureReason(err: unknown): SsoFailureReason {
  switch (errorCode(err)) {
    case 'sso_code_invalid':
      return 'invalid'
    case 'account_deactivated':
      return 'deactivated'
    case 'tenant_suspended':
      return 'suspended'
    default:
      return 'failed'
  }
}

/** POST the code; resolves with the same session payload as a password sign-in. */
export function exchangeSsoCode(code: string) {
  return auth.ssoExchange(code)
}
