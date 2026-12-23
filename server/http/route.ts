/**
 * defineRoute — the HTTP kernel every api/ route file goes through.
 *
 *   // one endpoint
 *   export default defineRoute({
 *     auth: 'session', methods: ['POST'], permission: 'admin.users',
 *     body: z.object({ … }),
 *     handler: async ctx => { …; return created(row) },
 *   })
 *
 *   // several methods on one URL (each with its own permission / schemas)
 *   export default route({ auth: 'session' })
 *     .get({ permission: 'reports.view', query: listQuery, handler: ctx => list(ctx) })
 *     .post({ permission: 'reports.create', body: createBody, handler: ctx => create(ctx) })
 *
 * Per request, in order:
 *   1. X-Request-Id (Vercel's id when present) and CORS; OPTIONS → 204.
 *   2. Method dispatch (HEAD runs GET); anything else → 405 method_not_allowed.
 *   3. Endpoint rate limits (before authentication, so they also protect sign-in).
 *   4. Authentication by mode:
 *        public    nobody; ctx.db is the primary database
 *        cron      `Authorization: Bearer $CRON_SECRET` (timing-safe); unset secret → 503
 *        session   session JWT, or an API key when the endpoint names a permission
 *                  (server/auth/principal.ts: active user, same org, org not suspended,
 *                  token_version matches)
 *        operator  session + platform.tenants + platform organisation (+ TOTP in production)
 *   5. Permissions (all listed are required) → 403 forbidden { required }.
 *   6. Read-only gate (server/http/readOnly.ts): an expired trial's mutation outside
 *      READ_ONLY_ALLOWLIST → 402 trial_expired; a public-demo mutation outside
 *      DEMO_READ_ONLY_ALLOWLIST → 403 demo_read_only.
 *   7. Query and body parsed with the endpoint's zod schemas → 400 invalid_query / invalid_body.
 *   8. Handler. Its return value is the response:
 *        plain value → 200 JSON · reply(status, body) / created(body) · undefined → 204 ·
 *        ctx.send.file / redirect / raw / stream → written by the handler.
 *   9. Anything thrown → server/http/errors.ts toResponse (one error contract, nothing raw leaks).
 */
import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { z, ZodType } from 'zod'
import { getDb } from '../platform/db.js'
import { consumeRateLimit, type RateLimit } from '../platform/rateLimit.js'
import { authenticate, type AuthFailure, type Principal } from '../auth/principal.js'
import { readOnlyRefusal } from './readOnly.js'
import { resolveLocale, t as translate, uiLanguageOf, type Locale, type MessageParams } from '../i18n/messages.js'
import { AppError, httpError, toResponse } from './errors.js'
import { cors } from './cors.js'
import { clientIp } from './ip.js'
import { contentDisposition } from './download.js'
import { describeError, log } from './log.js'
import {
  HANDLED,
  type BaseContext,
  type CronContext,
  type Method,
  type OperatorContext,
  type ParsedInput,
  type PublicContext,
  type Sender,
  type SessionContext,
} from './context.js'

export type AuthMode = 'public' | 'session' | 'operator' | 'cron'

export const PLATFORM_ORG_ID = '00000000-0000-0000-0000-0000000a0000'

type ContextFor<A extends AuthMode> = A extends 'public'
  ? PublicContext
  : A extends 'cron'
    ? CronContext
    : A extends 'operator'
      ? OperatorContext
      : SessionContext

/** A non-200 JSON response. */
export class Reply {
  constructor(
    readonly status: number,
    readonly body: unknown,
    readonly headers: Record<string, string> = {},
  ) {}
}
export const reply = (status: number, body: unknown, headers?: Record<string, string>) =>
  new Reply(status, body, headers)
export const created = (body: unknown) => new Reply(201, body)
export const accepted = (body: unknown) => new Reply(202, body)

export type HandlerResult = unknown

type Out<S> = S extends ZodType ? z.output<S> : undefined

export interface Endpoint<A extends AuthMode, QS extends ZodType | undefined, BS extends ZodType | undefined> {
  /** Every listed permission is required. Session routes with a permission also accept API keys. */
  permission?: string | readonly string[]
  /** Accept API keys (default: true when `permission` is set, false otherwise). */
  apiKeys?: boolean
  /** Query-string schema (values arrive as strings or string arrays). */
  query?: QS
  /** JSON body schema. */
  body?: BS
  /** Limits counted before authentication. */
  rateLimit?: (ctx: BaseContext) => RateLimit | RateLimit[]
  handler: (ctx: ContextFor<A> & ParsedInput<Out<QS>, Out<BS>>) => HandlerResult
}

export interface RouteOptions<A extends AuthMode> {
  auth: A
  /** Default permission for every endpoint that does not set its own. */
  permission?: string | readonly string[]
}

/** What the contract tests read off a route module. */
export interface EndpointMeta {
  method: Method
  auth: AuthMode
  permissions: readonly string[]
  hasQuery: boolean
  hasBody: boolean
}

export interface RouteHandler<A extends AuthMode> {
  (req: VercelRequest, res: VercelResponse): Promise<void>
  readonly meta: { auth: A; endpoints: EndpointMeta[] }
  get<QS extends ZodType | undefined = undefined>(e: Endpoint<A, QS, undefined>): RouteHandler<A>
  post<QS extends ZodType | undefined = undefined, BS extends ZodType | undefined = undefined>(
    e: Endpoint<A, QS, BS>,
  ): RouteHandler<A>
  put<QS extends ZodType | undefined = undefined, BS extends ZodType | undefined = undefined>(
    e: Endpoint<A, QS, BS>,
  ): RouteHandler<A>
  patch<QS extends ZodType | undefined = undefined, BS extends ZodType | undefined = undefined>(
    e: Endpoint<A, QS, BS>,
  ): RouteHandler<A>
  delete<QS extends ZodType | undefined = undefined, BS extends ZodType | undefined = undefined>(
    e: Endpoint<A, QS, BS>,
  ): RouteHandler<A>
  /** One endpoint for several methods (the handler reads ctx.method). */
  on<QS extends ZodType | undefined = undefined, BS extends ZodType | undefined = undefined>(
    methods: readonly Method[],
    e: Endpoint<A, QS, BS>,
  ): RouteHandler<A>
}

/** Endpoint with its generics erased for storage; the builder methods enforce the types. */
interface AnyEndpoint {
  permission?: string | readonly string[]
  apiKeys?: boolean
  query?: ZodType
  body?: ZodType
  rateLimit?: (ctx: BaseContext) => RateLimit | RateLimit[]
  handler: (ctx: never) => HandlerResult
}

function permsOf(p: string | readonly string[] | undefined): readonly string[] {
  if (!p) return []
  return typeof p === 'string' ? [p] : p
}

const READ_METHODS = new Set<Method>(['GET', 'HEAD'])

function authFailureError(reason: AuthFailure, apiKey: boolean): AppError {
  switch (reason) {
    case 'revoked':
      return httpError.unauthorized('session_revoked')
    case 'suspended':
      return httpError.unauthorized('tenant_suspended')
    case 'misconfigured':
      return new AppError(503, 'config_missing', { log: 'JWT_SECRET missing' })
    case 'unavailable':
      return new AppError(503, 'db_unavailable', { log: 'principal lookup failed' })
    case 'invalid':
      return httpError.unauthorized(apiKey ? 'invalid_api_key' : 'unauthorized')
    default:
      return httpError.unauthorized('unauthorized')
  }
}

function checkCron(req: VercelRequest): void {
  const secret = process.env.CRON_SECRET
  if (!secret) throw new AppError(503, 'cron_not_configured', { log: 'CRON_SECRET unset' })
  const given = Buffer.from(req.headers.authorization ?? '')
  const want = Buffer.from(`Bearer ${secret}`)
  if (given.length !== want.length || !timingSafeEqual(given, want)) throw httpError.unauthorized()
}

async function checkOperator(p: Principal): Promise<void> {
  if (!p.permissions.has('platform.tenants'))
    throw httpError.forbidden('forbidden', { details: { required: ['platform.tenants'] } })
  if (p.org !== PLATFORM_ORG_ID) throw httpError.forbidden('not_operator')
  if (process.env.NODE_ENV === 'production') {
    const mfa = (await getDb()`SELECT enabled FROM user_mfa WHERE user_id = ${p.sub} LIMIT 1`) as Array<{
      enabled: boolean
    }>
    if (!mfa[0]?.enabled) throw httpError.forbidden('operator_mfa_required')
  }
}

function makeSender(res: VercelResponse): Sender {
  return {
    file(f) {
      res.setHeader('Content-Type', f.contentType)
      if (f.filename)
        res.setHeader('Content-Disposition', contentDisposition(f.filename, f.disposition ?? 'attachment'))
      for (const [k, v] of Object.entries(f.headers ?? {})) res.setHeader(k, v)
      res.status(f.status ?? 200).end(typeof f.bytes === 'string' ? f.bytes : Buffer.from(f.bytes))
      return HANDLED
    },
    redirect(url, status = 302) {
      res.setHeader('Location', url)
      res.status(status).end()
      return HANDLED
    },
    raw(status, body, contentType, headers) {
      res.setHeader('Content-Type', contentType)
      for (const [k, v] of Object.entries(headers ?? {})) res.setHeader(k, v)
      res.status(status).end(body)
      return HANDLED
    },
    async stream(write) {
      await write(res)
      return HANDLED
    },
  }
}

function firstHeader(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

function methodOf(req: VercelRequest): Method | 'OPTIONS' | null {
  const m = (req.method ?? 'GET').toUpperCase()
  return (['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const).find((x) => x === m) ?? null
}

function writeJson(res: VercelResponse, status: number, body: unknown, headers: Record<string, string>): void {
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.status(status).json(body)
}

async function run<A extends AuthMode>(
  opts: RouteOptions<A>,
  endpoints: Map<Method, AnyEndpoint>,
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const requestId = firstHeader(req.headers['x-vercel-id'])?.slice(0, 120) || randomUUID()
  const extraHeaders: Record<string, string> = { 'X-Request-Id': requestId }
  res.setHeader('X-Request-Id', requestId)
  cors(res, req)
  const m = methodOf(req)
  if (m === 'OPTIONS') {
    res.status(204).end()
    return
  }

  const uiLanguage = uiLanguageOf(req.headers)
  let locale: Locale = resolveLocale({ uiLanguage, acceptLanguage: req.headers['accept-language'] })
  let zodSource: 'body' | 'query' | undefined
  const path = (() => {
    try {
      return new URL(req.url ?? '/', 'http://x').pathname
    } catch {
      return ''
    }
  })()

  try {
    const endpoint = m ? endpoints.get(m === 'HEAD' && !endpoints.has('HEAD') ? 'GET' : m) : undefined
    if (!m || !endpoint) throw httpError.methodNotAllowed([...endpoints.keys(), 'OPTIONS'])

    const base: BaseContext = {
      req,
      res,
      method: m,
      requestId,
      ip: clientIp(req),
      get locale() {
        return locale
      },
      t: (key: string, params?: MessageParams) => translate(locale, key, params),
      rateLimit: async (limit: RateLimit) => {
        const r = await consumeRateLimit(limit)
        if (r.allowed) {
          extraHeaders['X-RateLimit-Limit'] = String(r.limit)
          extraHeaders['X-RateLimit-Remaining'] = String(r.remaining)
          res.setHeader('X-RateLimit-Limit', String(r.limit))
          res.setHeader('X-RateLimit-Remaining', String(r.remaining))
          return
        }
        if (r.reason === 'store_unavailable')
          throw new AppError(503, 'unavailable', { log: `rate limit store down (${limit.key.split(':')[0]})` })
        throw httpError.tooManyRequests(r.retryAfter)
      },
      header: (name: string, value: string) => {
        extraHeaders[name] = value
        res.setHeader(name, value)
      },
      send: makeSender(res),
    }

    if (endpoint.rateLimit) {
      const limits = endpoint.rateLimit(base)
      for (const l of Array.isArray(limits) ? limits : [limits]) await base.rateLimit(l)
    }

    const required = permsOf(endpoint.permission ?? opts.permission)
    let ctx: BaseContext
    if (opts.auth === 'public' || opts.auth === 'cron') {
      if (opts.auth === 'cron') checkCron(req)
      ctx = base
      lazy(ctx, 'db', () => getDb())
    } else {
      const apiKeys = opts.auth === 'session' && (endpoint.apiKeys ?? required.length > 0)
      const auth = await authenticate(req, { apiKeys })
      if (!auth.ok) {
        const bearer = firstHeader(req.headers.authorization) ?? ''
        throw authFailureError(auth.reason, bearer.startsWith('Bearer aei_'))
      }
      const p = auth.principal
      locale = resolveLocale({
        uiLanguage,
        userLocale: p.locale,
        acceptLanguage: req.headers['accept-language'],
        market: p.market,
      })
      if (opts.auth === 'operator') await checkOperator(p)
      const missing = required.filter((x) => !p.permissions.has(x))
      if (missing.length > 0) throw httpError.forbidden('forbidden', { details: { required } })
      // Read-only organisations (expired trial → 402, public demo → 403): reads keep
      // working, mutations only on the reason's allow-list (server/auth/principal.ts).
      if (!READ_METHODS.has(m)) {
        const refused = readOnlyRefusal(p, req)
        if (refused) throw refused
      }
      ctx = Object.assign(base, {
        principal: p,
        token: p,
        orgId: p.org,
        userId: p.userId,
        can: (perm: string) => p.permissions.has(perm),
        requirePermission: (...perms: string[]) => {
          if (!perms.every((x) => p.permissions.has(x)))
            throw httpError.forbidden('forbidden', { details: { required: perms } })
        },
        ...(opts.auth === 'operator' ? { operatorEmail: p.email } : {}),
      })
      // Resolved on first use: routes that never touch a database do not open one,
      // and routes that never touch tenant data do not need the region database.
      lazy(ctx, 'db', () => getDb())
      lazy(ctx, 'sql', () => getDb(p.org_region))
    }

    zodSource = 'query'
    // Hand-built requests (tests, scripts) may carry no query object.
    const rawQuery: unknown = req.query
    const query: unknown = endpoint.query ? endpoint.query.parse(rawQuery ?? {}) : undefined
    zodSource = 'body'
    const body: unknown = endpoint.body ? endpoint.body.parse(req.body ?? {}) : undefined
    zodSource = undefined

    const result = await endpoint.handler(Object.assign(ctx, { query, body }) as never)
    if (result === HANDLED) return
    if (result instanceof Reply) {
      writeJson(res, result.status, result.body, result.headers)
      return
    }
    if (result === undefined) {
      res.status(204).end()
      return
    }
    res.status(200).json(result)
  } catch (err) {
    const out = toResponse(err, { locale, requestId, zodSource })
    if (out.unexpected) {
      log.error('request failed', {
        requestId,
        route: path,
        method: m ?? String(req.method),
        status: out.status,
        code: out.body.code,
        ...describeError(err),
      })
    } else if (out.status >= 500) {
      log.warn('request refused', {
        requestId,
        route: path,
        method: m ?? String(req.method),
        status: out.status,
        code: out.body.code,
        detail: out.log,
      })
    }
    writeJson(res, out.status, out.body, { ...extraHeaders, ...out.headers })
  }
}

/** Build a multi-method route; add endpoints with .get / .post / .put / .patch / .delete / .on. */
/** Define `obj[key]` as a value computed on first read (then cached). */
function lazy(obj: object, key: string, make: () => unknown): void {
  let value: unknown
  let made = false
  Object.defineProperty(obj, key, {
    enumerable: true,
    get: () => {
      if (!made) {
        value = make()
        made = true
      }
      return value
    },
  })
}

export function route<A extends AuthMode>(opts: RouteOptions<A>): RouteHandler<A> {
  const endpoints = new Map<Method, AnyEndpoint>()
  const meta: { auth: A; endpoints: EndpointMeta[] } = { auth: opts.auth, endpoints: [] }
  const handler = ((req: VercelRequest, res: VercelResponse) => run(opts, endpoints, req, res)) as RouteHandler<A>
  const add = (methods: readonly Method[], e: AnyEndpoint) => {
    for (const method of methods) {
      if (endpoints.has(method)) throw new Error(`defineRoute: ${method} registered twice`)
      endpoints.set(method, e)
      meta.endpoints.push({
        method,
        auth: opts.auth,
        permissions: permsOf(e.permission ?? opts.permission),
        hasQuery: Boolean(e.query),
        hasBody: Boolean(e.body),
      })
    }
    return handler
  }
  Object.defineProperty(handler, 'meta', { value: meta, enumerable: true })
  Object.assign(handler, {
    get: (e: AnyEndpoint) => add(['GET'], e),
    post: (e: AnyEndpoint) => add(['POST'], e),
    put: (e: AnyEndpoint) => add(['PUT'], e),
    patch: (e: AnyEndpoint) => add(['PATCH'], e),
    delete: (e: AnyEndpoint) => add(['DELETE'], e),
    on: (methods: readonly Method[], e: AnyEndpoint) => add(methods, e),
  })
  return handler
}

export interface RouteSpec<
  A extends AuthMode,
  QS extends ZodType | undefined,
  BS extends ZodType | undefined,
> extends Endpoint<A, QS, BS> {
  auth: A
  methods: readonly Method[]
}

/** A route with one endpoint (one or several methods sharing a handler). */
export function defineRoute<
  A extends AuthMode,
  QS extends ZodType | undefined = undefined,
  BS extends ZodType | undefined = undefined,
>(spec: RouteSpec<A, QS, BS>): RouteHandler<A> {
  const { auth, methods, ...endpoint } = spec
  return route({ auth }).on<QS, BS>(methods, endpoint)
}
