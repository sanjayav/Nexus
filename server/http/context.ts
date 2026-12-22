/**
 * The typed request context every route handler receives (server/http/route.ts).
 *
 *   BaseContext     every route: request/response, requestId, client ip, locale, t()
 *   PublicContext   + `db` (primary database); locale from Accept-Language
 *   PublicActionContext  a PublicContext as seen by token-gated registry entries
 *   CronContext     + `db`
 *   SessionContext  + the authenticated `principal`, `orgId`, region-routed `sql`,
 *                   `can()` / `requirePermission()`, and `token` (the principal,
 *                   for domain helpers that take a token)
 *   OperatorContext + `operatorEmail` (Nexus staff in the platform organisation)
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { Locale, MessageParams } from '../i18n/messages.js'
import type { Sql } from '../platform/db.js'
import type { RateLimit } from '../platform/rateLimit.js'
import type { Principal } from '../auth/principal.js'

export type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Marker returned by ctx.send.* : the response has been written. */
export const HANDLED: unique symbol = Symbol.for('nexus.http.handled')
export type Handled = typeof HANDLED

export interface FileReply {
  bytes: Buffer | Uint8Array | string
  contentType: string
  filename?: string
  disposition?: 'attachment' | 'inline'
  headers?: Record<string, string>
  status?: number
}

/** Writers for responses that are not a JSON body. */
export interface Sender {
  /** Binary / text file with a safe Content-Disposition. */
  file(f: FileReply): Handled
  /** Redirect (302 by default). */
  redirect(url: string, status?: 301 | 302 | 303 | 307 | 308): Handled
  /** Raw body with a content type (XML, HTML, CSV, SCIM JSON, …). */
  raw(status: number, body: string | Buffer, contentType: string, headers?: Record<string, string>): Handled
  /** Stream: the callback writes to `res` itself (zip archives). Resolve when done. */
  stream(write: (res: VercelResponse) => Promise<void>): Promise<Handled>
}

export interface BaseContext {
  req: VercelRequest
  res: VercelResponse
  method: Method
  requestId: string
  /** Client IP (server/http/ip.ts; trusts proxy headers only behind a configured proxy). */
  ip: string
  /** Caller's language: user setting → Accept-Language → organisation market → en. */
  locale: Locale
  /** Server dictionary lookup in the caller's language. */
  t(key: string, params?: MessageParams): string
  /** Count this request against a limit; throws 429 rate_limited (or 503 when a fail-closed store is down). */
  rateLimit(limit: RateLimit): Promise<void>
  /** Set a response header (on success and error responses alike). */
  header(name: string, value: string): void
  send: Sender
}

export interface PublicContext extends BaseContext {
  /** Primary database (control plane). */
  db: Sql
}

export type CronContext = PublicContext

/**
 * Context of a token-gated public registry entry (`permission: 'public'`,
 * server/http/registry.ts definePublicAction): the public context — request
 * id, client ip, `locale` and `t()` from the caller's Accept-Language, rate
 * limits, the primary database — and no principal. `can` exists only so
 * dispatch() can treat every context alike; a public caller holds no
 * permission.
 */
export interface PublicActionContext extends PublicContext {
  can?: (permission: string) => boolean
}

export interface SessionContext extends BaseContext {
  principal: Principal
  /** Alias of `principal`, for helpers that take a token (sub / org / email / org_region). */
  token: Principal
  orgId: string
  /** The caller's user id; null for API keys. */
  userId: string | null
  /** The organisation's region database (data-residency routing). */
  sql: Sql
  /** Primary database (control plane: users, organisations, audit). */
  db: Sql
  can(permission: string): boolean
  /** Throws 403 forbidden unless the caller holds every permission. */
  requirePermission(...permissions: string[]): void
}

export interface OperatorContext extends SessionContext {
  operatorEmail: string
}

export interface ParsedInput<Q, B> {
  query: Q
  body: B
}
