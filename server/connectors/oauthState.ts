/**
 * Browser binding for connector OAuth (login-CSRF / consent-phishing guard).
 *
 * /api/connectors/oauth/start sets an HttpOnly cookie holding an HMAC of the
 * one-time `state`; the public callback accepts the state only from a browser
 * that carries that cookie. A colleague who is sent someone else's
 * authorisation link therefore cannot attach their ERP account to the
 * sender's organisation: the callback refuses with `invalid_state`.
 */
import crypto from 'node:crypto'
import { appBaseUrl } from '../platform/appUrl.js'
import { getSecret } from '../auth/tokens.js'
import { tokenCookie } from '../auth/ssoExchange.js'

export const OAUTH_STATE_COOKIE = 'nexus_oauth_state'
const COOKIE_PATH = '/api/connectors/oauth'
/** Matches the oauth_state row lifetime (10 minutes). */
const COOKIE_TTL_SECONDS = 600

function binding(state: string): string {
  return crypto.createHmac('sha256', getSecret()).update(`connector-oauth:${state}`).digest('base64url')
}

/** Set-Cookie value that binds `state` to the browser that started the flow. */
export function oauthStateCookie(state: string): string {
  return [
    `${OAUTH_STATE_COOKIE}=${binding(state)}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${COOKIE_TTL_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(appBaseUrl().startsWith('https:') ? ['Secure'] : []),
  ].join('; ')
}

/** True when the request's Cookie header carries the binding for `state`. */
export function oauthStateBound(state: string, cookieHeader: string | string[] | undefined): boolean {
  const presented = tokenCookie(cookieHeader, OAUTH_STATE_COOKIE)
  if (!presented) return false
  const a = Buffer.from(presented)
  const b = Buffer.from(binding(state))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
