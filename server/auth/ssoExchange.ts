/**
 * One-time SSO exchange codes (db/migrations/0505_token_routing.sql).
 *
 * The WorkOS callback must hand the browser a session without putting the
 * session token in a URL (history, logs, Referer). It instead:
 *   1. issues a random 256-bit code, single use, valid SSO_CODE_TTL_SECONDS,
 *      stored only as its SHA-256 together with the SHA-256 of a random
 *      browser-binding value;
 *   2. sets the binding value as an HttpOnly cookie scoped to /api/auth/sso;
 *   3. redirects to `${APP_BASE_URL}/?sso_code=<code>`.
 * The SPA POSTs the code to /api/auth/sso/exchange; the browser sends the
 * cookie with it. Redeeming consumes the code atomically (a replay, an expired
 * code or a code presented without its cookie all answer 400 sso_code_invalid)
 * and only then is the session issued — so a code read from a log or a
 * browser history is worthless, and a session exists only in the response
 * body of the exchange.
 */
import { createHash, randomBytes } from 'node:crypto'
import type { Sql } from '../platform/db.js'
import { appBaseUrl } from '../platform/appUrl.js'
import { httpError } from '../http/errors.js'
import { findUserById } from './repo.js'
import type { SignInSubject } from './signIn.js'
import { SSO_CODE_TTL_SECONDS } from '../../shared/contracts/auth.js'

/** Cookie carrying the browser-binding value between the callback and the exchange. */
export const SSO_BINDING_COOKIE = 'nexus_sso_binding'
const COOKIE_PATH = '/api/auth/sso'

const sha256 = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex')
const randomToken = () => randomBytes(32).toString('base64url')

export interface IssuedExchange {
  /** Goes into the redirect URL. */
  code: string
  /** Goes into the HttpOnly cookie. */
  binding: string
}

/** Store a fresh code for a resolved SSO subject (control-plane database). */
export async function issueSsoExchangeCode(
  sql: Sql,
  subject: SignInSubject,
  ip: string | null,
): Promise<IssuedExchange> {
  const code = randomToken()
  const binding = randomToken()
  // Spent and expired codes are worthless; keep the table small.
  await sql`DELETE FROM sso_exchange_codes WHERE expires_at < now() - interval '1 hour'`
  await sql`
    INSERT INTO sso_exchange_codes (code_sha256, binding_sha256, user_id, org_id, expires_at, created_ip)
    VALUES (${sha256(code)}, ${sha256(binding)}, ${subject.userId}, ${subject.orgId},
            now() + make_interval(secs => ${SSO_CODE_TTL_SECONDS}), ${ip})
  `
  return { code, binding }
}

/**
 * Consume a code presented with its binding cookie and return the subject to
 * sign in. Throws 400 sso_code_invalid (unknown, used, expired, wrong or
 * missing binding), 403 account_deactivated / tenant_suspended when the
 * account changed since the callback.
 */
export async function redeemSsoExchangeCode(sql: Sql, code: string, binding: string | null): Promise<SignInSubject> {
  if (!binding) throw httpError.badRequest('sso_code_invalid')
  const rows = (await sql`
    UPDATE sso_exchange_codes SET consumed_at = now()
     WHERE code_sha256 = ${sha256(code)} AND binding_sha256 = ${sha256(binding)}
       AND consumed_at IS NULL AND expires_at > now()
    RETURNING user_id, org_id
  `) as Array<{ user_id: string; org_id: string }>
  const hit = rows.at(0)
  if (!hit) throw httpError.badRequest('sso_code_invalid')
  const user = await findUserById(sql, hit.user_id)
  if (!user || user.org_id !== hit.org_id) throw httpError.badRequest('sso_code_invalid')
  if (user.is_active === false) throw httpError.forbidden('account_deactivated')
  if (user.org_status === 'suspended') throw httpError.forbidden('tenant_suspended')
  return { userId: user.id, orgId: user.org_id, email: user.email, region: user.org_region }
}

function secureCookies(): boolean {
  return appBaseUrl().startsWith('https:')
}

/** Set-Cookie value that carries the binding to the exchange request. */
export function bindingCookie(binding: string): string {
  return [
    `${SSO_BINDING_COOKIE}=${binding}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${SSO_CODE_TTL_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(secureCookies() ? ['Secure'] : []),
  ].join('; ')
}

/** Set-Cookie value that removes the binding once the code is spent. */
export function clearedBindingCookie(): string {
  return [
    `${SSO_BINDING_COOKIE}=`,
    `Path=${COOKIE_PATH}`,
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
    ...(secureCookies() ? ['Secure'] : []),
  ].join('; ')
}

/** A 43-character base64url cookie value from a Cookie header, or null. */
export function tokenCookie(header: string | string[] | undefined, name: string): string | null {
  const raw = Array.isArray(header) ? header.join('; ') : (header ?? '')
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== name) continue
    const value = part.slice(eq + 1).trim()
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null
  }
  return null
}

/** The binding value from a Cookie header, or null. */
export function bindingFromCookieHeader(header: string | string[] | undefined): string | null {
  return tokenCookie(header, SSO_BINDING_COOKIE)
}

/**
 * Browser binding of the SSO round trip itself (login-CSRF guard): initiate
 * sets this HttpOnly nonce cookie and puts its hash in the signed `state`;
 * the callback accepts the state only from the browser holding the nonce.
 */
export const SSO_STATE_COOKIE = 'nexus_sso_state'
export const SSO_STATE_TTL_SECONDS = 600

export function stateCookie(nonce: string): string {
  return [
    `${SSO_STATE_COOKIE}=${nonce}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${SSO_STATE_TTL_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(secureCookies() ? ['Secure'] : []),
  ].join('; ')
}
