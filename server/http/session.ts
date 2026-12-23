/**
 * Session for routes whose one URL serves both public token-gated entries
 * and signed-in views / actions (/api/org, /api/reports, /api/workflow).
 * Such a route is `auth: 'public'`; everything that is not in its public
 * registry calls `orgSession()` first, which applies exactly the kernel's
 * session semantics (route.ts):
 *   - session JWT only (no API keys — these routes act as a person);
 *   - active user, same org, org not suspended, token_version matches
 *     (server/auth/principal.ts);
 *   - read-only gate on mutations (server/http/readOnly.ts): expired trial →
 *     402 trial_expired, public demo → 403 demo_read_only.
 * Permissions are checked per registry entry by dispatch().
 */
import { getDb } from '../platform/db.js'
import { authenticate, type AuthFailure } from '../auth/principal.js'
import { readOnlyRefusal } from './readOnly.js'
import { AppError, httpError, isPgError, pgToAppError, type ExposableError } from './errors.js'
import { resolveLocale, t as translate, uiLanguageOf, type MessageParams } from '../i18n/messages.js'
import type { PublicContext, SessionContext } from './context.js'

function failure(reason: AuthFailure): AppError {
  switch (reason) {
    case 'revoked':
      return httpError.unauthorized('session_revoked')
    case 'suspended':
      return httpError.unauthorized('tenant_suspended')
    case 'misconfigured':
      return new AppError(503, 'config_missing', { log: 'JWT_SECRET missing' })
    case 'unavailable':
      return new AppError(503, 'db_unavailable', { log: 'principal lookup failed' })
    default:
      return httpError.unauthorized('unauthorized')
  }
}

export async function orgSession(ctx: PublicContext): Promise<SessionContext> {
  const auth = await authenticate(ctx.req, { apiKeys: false })
  if (!auth.ok) throw failure(auth.reason)
  const p = auth.principal
  const locale = resolveLocale({
    uiLanguage: uiLanguageOf(ctx.req.headers),
    userLocale: p.locale,
    acceptLanguage: ctx.req.headers['accept-language'],
    market: p.market,
  })
  if (ctx.method !== 'GET' && ctx.method !== 'HEAD') {
    const refused = readOnlyRefusal(p, ctx.req, locale)
    if (refused) throw refused
  }
  let regionSql: ReturnType<typeof getDb> | undefined
  const session: SessionContext = {
    req: ctx.req,
    res: ctx.res,
    method: ctx.method,
    requestId: ctx.requestId,
    ip: ctx.ip,
    locale,
    t: (key: string, params?: MessageParams) => translate(locale, key, params),
    rateLimit: (limit) => ctx.rateLimit(limit),
    header: (name, value) => ctx.header(name, value),
    send: ctx.send,
    principal: p,
    token: p,
    orgId: p.org,
    userId: p.userId,
    db: ctx.db,
    get sql() {
      return (regionSql ??= getDb(p.org_region))
    },
    can: (perm: string) => p.permissions.has(perm),
    requirePermission: (...perms: string[]) => {
      if (!perms.every((x) => p.permissions.has(x)))
        throw httpError.forbidden('forbidden', { details: { required: perms } })
    },
  }
  return session
}

function isExposable(e: unknown): e is ExposableError {
  return typeof e === 'object' && e !== null && typeof (e as { toAppError?: unknown }).toAppError === 'function'
}

/**
 * Runs `work` and renders a refused request in the session's language. The
 * kernel of a public route only knows the Accept-Language locale; the user's
 * own setting must win (as on session routes). Unexpected errors pass through.
 */
export async function inSessionLocale<T>(s: SessionContext, work: () => T | Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (e) {
    const known = e instanceof AppError ? e : isExposable(e) ? e.toAppError() : isPgError(e) ? pgToAppError(e) : null
    // 5xx keep their original error so the kernel logs the stack.
    if (!known || known.locale || known.status >= 500) throw e
    throw new AppError(known.status, known.code, {
      params: known.params,
      messageKey: known.messageKey,
      locale: s.locale,
      details: known.details,
      headers: known.headers,
      log: known.message,
      cause: e,
    })
  }
}
