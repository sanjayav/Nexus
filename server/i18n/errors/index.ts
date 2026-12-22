/**
 * Client-visible error messages, keyed `error.<code>` (server/http/errors.ts).
 *
 * Every `code` a route can answer with has an entry in English and Simplified
 * Chinese; src/test/node/server-route-contract.test.ts fails when a literal
 * code in api/ or server/ has none. Messages are plain sentences for end
 * users: no SQL, no stack traces, no provider text. `error.status.<n>` is the
 * fallback per HTTP status. One file per area so the catalogue stays readable;
 * a code must not be defined in two areas.
 */
import { CORE_EN, CORE_ZH } from './core.js'
import { AUTH_EN, AUTH_ZH } from './auth.js'
import { DATA_EN, DATA_ZH } from './data.js'
import { ADMIN_EN, ADMIN_ZH } from './admin.js'
import { ORG_EN, ORG_ZH } from './org.js'
import { LIFECYCLE_EN, LIFECYCLE_ZH } from './lifecycle.js'

export const ERRORS_EN = { ...CORE_EN, ...AUTH_EN, ...DATA_EN, ...ADMIN_EN, ...ORG_EN, ...LIFECYCLE_EN } as const
export type ErrorKey = keyof typeof ERRORS_EN

export const ERRORS_ZH: Record<ErrorKey, string> = {
  ...CORE_ZH,
  ...AUTH_ZH,
  ...DATA_ZH,
  ...ADMIN_ZH,
  ...ORG_ZH,
  ...LIFECYCLE_ZH,
}

/** Codes defined in more than one area file (must be empty; checked by the contract test). */
export const DUPLICATE_ERROR_KEYS: string[] = (() => {
  const seen = new Map<string, number>()
  for (const area of [CORE_EN, AUTH_EN, DATA_EN, ADMIN_EN, ORG_EN, LIFECYCLE_EN]) {
    for (const k of Object.keys(area)) seen.set(k, (seen.get(k) ?? 0) + 1)
  }
  return [...seen].filter(([, n]) => n > 1).map(([k]) => k)
})()
