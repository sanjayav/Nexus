/**
 * The ONE error contract of the HTTP API.
 *
 * Every error response is JSON:
 *
 *   { error: <message in the caller's language>, code: <stable snake_case id>, requestId?, …details }
 *
 *   - `code` is what clients branch on; `error` is for display only.
 *   - The message ALWAYS comes from the server dictionary (`error.<code>` in
 *     server/i18n/messages.ts, en + zh), never from an exception's text. An
 *     exception message is written to the log, never to the response — so
 *     SQL, stack traces, provider errors and file paths cannot leak.
 *   - `requestId` is on every 5xx body (and every response as `X-Request-Id`)
 *     so a user can quote it and the operator can find the log line.
 *
 * Mapping (toResponse):
 *   AppError (or anything exposing toAppError())  → its status / code / details
 *   ZodError                                      → 400 invalid_body (or invalid_query) + issues
 *   Postgres SQLSTATE 23505                       → 409 conflict
 *                    23503                        → 409 reference_conflict
 *                    22P02 22001 22003 22007 22008 23502 23514 → 400 invalid_input
 *                    40001 40P01                  → 409 retry
 *                    57014                        → 503 timeout
 *                    08xxx 53300 57P01-57P03      → 503 db_unavailable
 *   anything else                                 → 500 server_error (logged with requestId)
 */
import { ZodError } from 'zod'
import { hasMessage, t, type Locale, type MessageParams } from '../i18n/messages.js'

/** A JSON value the response body may carry next to `error` and `code`. */
export type Details = Record<string, unknown>

export interface AppErrorOptions {
  /** Interpolation values for the `error.<code>` message. */
  params?: MessageParams
  /** Use this dictionary key instead of `error.<code>` (context-specific wording for a shared code). */
  messageKey?: string
  /** Render the message in this language instead of the caller's (e.g. the language chosen on a form). */
  locale?: Locale
  /** Extra JSON fields merged into the body (e.g. `failures`, `retryAfter`, `fields`). */
  details?: Details
  /** Response headers (e.g. Retry-After). */
  headers?: Record<string, string>
  /** Internal description for the log. Never sent to the client. */
  log?: string
  cause?: unknown
}

/**
 * An expected failure the client should see. `code` is the contract;
 * the client-visible text comes from `error.<code>` in the dictionary.
 */
export class AppError extends Error {
  readonly status: number
  readonly code: string
  readonly params?: MessageParams
  readonly messageKey?: string
  readonly locale?: Locale
  readonly details?: Details
  readonly headers?: Record<string, string>

  constructor(status: number, code: string, opts: AppErrorOptions = {}) {
    super(opts.log ?? code)
    this.name = 'AppError'
    if (opts.cause !== undefined) Object.defineProperty(this, 'cause', { value: opts.cause, enumerable: false })
    this.status = status
    this.code = code
    this.params = opts.params
    this.messageKey = opts.messageKey
    this.locale = opts.locale
    this.details = opts.details
    this.headers = opts.headers
  }
}

/** Implemented by domain errors (storage, residency, …) that know their public form. */
export interface ExposableError {
  toAppError(): AppError
}

function isExposable(e: unknown): e is ExposableError {
  return typeof e === 'object' && e !== null && typeof (e as { toAppError?: unknown }).toAppError === 'function'
}

/** Shorthands for the common statuses. */
export const httpError = {
  badRequest: (code = 'invalid_input', opts?: AppErrorOptions) => new AppError(400, code, opts),
  unauthorized: (code = 'unauthorized', opts?: AppErrorOptions) => new AppError(401, code, opts),
  paymentRequired: (code: string, opts?: AppErrorOptions) => new AppError(402, code, opts),
  forbidden: (code = 'forbidden', opts?: AppErrorOptions) => new AppError(403, code, opts),
  notFound: (code = 'not_found', opts?: AppErrorOptions) => new AppError(404, code, opts),
  methodNotAllowed: (allowed: readonly string[]) =>
    new AppError(405, 'method_not_allowed', { headers: { Allow: allowed.join(', ') } }),
  conflict: (code = 'conflict', opts?: AppErrorOptions) => new AppError(409, code, opts),
  gone: (code = 'gone', opts?: AppErrorOptions) => new AppError(410, code, opts),
  tooLarge: (code = 'too_large', opts?: AppErrorOptions) => new AppError(413, code, opts),
  unsupportedType: (code = 'unsupported_type', opts?: AppErrorOptions) => new AppError(415, code, opts),
  unprocessable: (code: string, opts?: AppErrorOptions) => new AppError(422, code, opts),
  tooManyRequests: (retryAfterSeconds: number, code = 'rate_limited') =>
    new AppError(429, code, {
      details: { retryAfter: retryAfterSeconds },
      headers: { 'Retry-After': String(retryAfterSeconds) },
    }),
  unavailable: (code = 'unavailable', opts?: AppErrorOptions) => new AppError(503, code, opts),
  badGateway: (code = 'upstream_failed', opts?: AppErrorOptions) => new AppError(502, code, opts),
} as const

// ─── Postgres ──────────────────────────────────────────────────────────────

interface PgErrorLike {
  code: string
  severity?: string
  routine?: string
  constraint?: string
  table?: string
}

/** node-postgres DatabaseError (duck-typed: SQLSTATE is five chars, plus a severity). */
export function isPgError(e: unknown): e is PgErrorLike {
  if (typeof e !== 'object' || e === null) return false
  const code = (e as { code?: unknown }).code
  return (
    typeof code === 'string' &&
    /^[0-9A-Z]{5}$/.test(code) &&
    (typeof (e as { severity?: unknown }).severity === 'string' ||
      typeof (e as { routine?: unknown }).routine === 'string')
  )
}

/** SQLSTATE → public error; null = unexpected (500). */
export function pgToAppError(e: PgErrorLike): AppError | null {
  const c = e.code
  if (c === '23505') return new AppError(409, 'conflict', { log: `unique violation ${e.constraint ?? ''}` })
  if (c === '23503')
    return new AppError(409, 'reference_conflict', { log: `foreign key violation ${e.constraint ?? ''}` })
  if (['22P02', '22001', '22003', '22007', '22008', '23502', '23514'].includes(c)) {
    return new AppError(400, 'invalid_input', { log: `sqlstate ${c} ${e.constraint ?? ''}` })
  }
  if (c === '40001' || c === '40P01') return new AppError(409, 'retry', { log: `sqlstate ${c}` })
  if (c === '57014') return new AppError(503, 'timeout', { log: 'statement timeout' })
  if (c.startsWith('08') || c === '53300' || c === '57P01' || c === '57P02' || c === '57P03') {
    return new AppError(503, 'db_unavailable', { log: `sqlstate ${c}` })
  }
  return null
}

// ─── Mapping ───────────────────────────────────────────────────────────────

export interface ErrorResponse {
  status: number
  body: { error: string; code: string; requestId?: string } & Details
  headers: Record<string, string>
  /** True when the error was unexpected and must be logged with its stack. */
  unexpected: boolean
  /** Internal description (never sent). */
  log: string
}

export interface MapOptions {
  locale: Locale
  requestId: string
  /** Which part of the request a ZodError came from. */
  zodSource?: 'body' | 'query'
}

/** Localised message for an error code; generic per-status text when the code has no entry. */
export function errorMessage(locale: Locale, code: string, status: number, params?: MessageParams): string {
  const key = `error.${code}`
  if (hasMessage(key)) return t(locale, key, params)
  const generic = `error.status.${status >= 500 ? 500 : status}`
  return hasMessage(generic) ? t(locale, generic) : t(locale, 'error.status.500')
}

function zodIssues(e: ZodError) {
  return e.issues.slice(0, 10).map((i) => ({ path: i.path.map(String).join('.'), code: i.code, message: i.message }))
}

function fromAppError(e: AppError, o: MapOptions, unexpected = false): ErrorResponse {
  const headers = { ...(e.headers ?? {}) }
  const body: ErrorResponse['body'] = {
    ...(e.details ?? {}),
    error:
      e.messageKey && hasMessage(e.messageKey)
        ? t(e.locale ?? o.locale, e.messageKey, e.params)
        : errorMessage(e.locale ?? o.locale, e.code, e.status, e.params),
    code: e.code,
  }
  if (e.status >= 500) body.requestId = o.requestId
  return { status: e.status, body, headers, unexpected, log: e.message }
}

/** Turn anything thrown by a handler into the response contract above. */
export function toResponse(err: unknown, o: MapOptions): ErrorResponse {
  if (err instanceof AppError) return fromAppError(err, o)
  if (isExposable(err)) return fromAppError(err.toAppError(), o)
  if (err instanceof ZodError) {
    const code = o.zodSource === 'query' ? 'invalid_query' : 'invalid_body'
    return {
      status: 400,
      body: { error: errorMessage(o.locale, code, 400), code, issues: zodIssues(err) },
      headers: {},
      unexpected: false,
      log: code,
    }
  }
  if (isPgError(err)) {
    const mapped = pgToAppError(err)
    if (mapped) {
      const r = fromAppError(mapped, o)
      // Server-side faults (timeouts, connection loss) are still worth the stack.
      return { ...r, unexpected: mapped.status >= 500 }
    }
  }
  const log = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
  return {
    status: 500,
    body: { error: errorMessage(o.locale, 'server_error', 500), code: 'server_error', requestId: o.requestId },
    headers: {},
    unexpected: true,
    log,
  }
}
