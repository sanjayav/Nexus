/**
 * Who is calling: the ONE authentication path of the API (server/http/route.ts
 * calls it for every non-public route).
 *
 * A bearer is either
 *   - a session JWT (server/auth/tokens.ts), checked against the database on
 *     EVERY request in one query: the user exists, is active, still belongs to
 *     the token's organisation, the organisation is not suspended, and the
 *     token's `tv` equals users.token_version (revocation). The same query
 *     returns the user's permissions, operator flag, locale, market and
 *     whether the organisation is read-only (its trial has ended, or it is
 *     the shared public demo); or
 *   - an API key (`aei_…`, table api_keys), whose permissions are its scopes.
 *     Keys of suspended organisations, inactive or expired keys do not
 *     authenticate.
 */
import { log } from '../http/log.js'
import crypto from 'node:crypto'
import type { VercelRequest } from '@vercel/node'
import { getDb, orgRegion, type Region } from '../platform/db.js'
import { PLATFORM_PERMISSIONS } from '../../shared/access/index.js'
import { subscriptionOf, isReadOnly } from '../../shared/subscription.js'
import { getSecret, verifySessionJwt, type SessionClaims, type TokenPayload } from './tokens.js'

export const API_KEY_PREFIX = 'aei_'

/**
 * Why an organisation is read-only:
 *   trial_expired  its free trial ended → mutations answer 402 `trial_expired`
 *                  outside READ_ONLY_ALLOWLIST;
 *   public_demo    it is the shared public demo (organisations.is_public_demo,
 *                  or a session issued by the demo button) → mutations answer
 *                  403 `demo_read_only` outside the much narrower
 *                  DEMO_READ_ONLY_ALLOWLIST. The demo wins over the trial.
 */
export type ReadOnlyReason = 'trial_expired' | 'public_demo'

export interface ReadOnlyState {
  reason: ReadOnlyReason
  trialEndsAt: string | null
}

/**
 * The authenticated caller. Structurally a TokenPayload (sub / org / email /
 * org_region), so domain helpers that take a token accept it.
 */
export interface Principal extends TokenPayload {
  kind: 'user' | 'api_key'
  /** User id for people; null for API keys (whose `sub` is `apikey:<id>`). */
  userId: string | null
  org_region: Region
  permissions: Set<string>
  roleSlugs: Set<string>
  isOperator: boolean
  /** users.locale (people only). */
  locale: string | null
  /** org_settings.market. */
  market: 'global' | 'cn' | null
  /** Set when the organisation is read-only (trial ended → 402, public demo → 403). */
  readOnly: ReadOnlyState | null
  /** Session claims (people only). */
  session: SessionClaims | null
}

/** Why authentication failed — drives the 401 code. */
export type AuthFailure = 'missing' | 'invalid' | 'revoked' | 'inactive' | 'suspended' | 'misconfigured' | 'unavailable'

export type AuthResult = { ok: true; principal: Principal } | { ok: false; reason: AuthFailure }

export function bearerOf(req: Pick<VercelRequest, 'headers'>): string | null {
  const h = req.headers.authorization
  if (typeof h !== 'string' || !h.startsWith('Bearer ')) return null
  const raw = h.slice(7).trim()
  return raw || null
}

export function readOnlyState(
  plan: unknown,
  trialEndsAt: string | Date | null | undefined,
  publicDemo = false,
): ReadOnlyState | null {
  if (publicDemo) return { reason: 'public_demo', trialEndsAt: null }
  const sub = subscriptionOf({ plan, trialEndsAt })
  return isReadOnly(sub) ? { reason: 'trial_expired', trialEndsAt: sub.trialEndsAt } : null
}

/** True for a caller in the shared public demo (organisation flag or demo-button session). */
export function isPublicDemo(p: Pick<Principal, 'readOnly'>): boolean {
  return p.readOnly?.reason === 'public_demo'
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface SessionRow {
  is_active: boolean | null
  org_id: string | null
  token_version: number | null
  locale: string | null
  org_status: string | null
  plan: string | null
  trial_ends_at: string | null
  public_demo: boolean | null
  market: string | null
  is_operator: boolean
  perms: Array<string | null> | null
  slugs: Array<string | null> | null
}

const strings = (xs: Array<string | null> | null): string[] => (xs ?? []).filter((x): x is string => Boolean(x))

async function authenticateSession(raw: string): Promise<AuthResult> {
  try {
    getSecret()
  } catch {
    console.error(JSON.stringify({ level: 'error', msg: 'JWT_SECRET missing or too short' }))
    return { ok: false, reason: 'misconfigured' }
  }
  const claims = await verifySessionJwt(raw)
  if (!claims || !UUID_RE.test(claims.sub)) return { ok: false, reason: 'invalid' }
  let row: SessionRow | undefined
  try {
    const rows = (await getDb()`
      SELECT u.is_active, u.org_id, u.token_version, to_jsonb(u)->>'locale' AS locale,
             o.status AS org_status, o.plan, to_jsonb(o)->>'trial_ends_at' AS trial_ends_at,
             COALESCE((to_jsonb(o)->>'is_public_demo')::boolean, false) AS public_demo,
             s.market,
             EXISTS (SELECT 1 FROM platform_operators po WHERE po.user_id = u.id) AS is_operator,
             ARRAY(SELECT DISTINCT p.resource || '.' || p.action
                     FROM user_roles ur
                     JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
                     JOIN role_permissions rp ON rp.role_id = r.id
                     JOIN permissions p ON p.id = rp.permission_id
                    WHERE ur.user_id = u.id) AS perms,
             ARRAY(SELECT DISTINCT r.slug
                     FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
                    WHERE ur.user_id = u.id) AS slugs
        FROM users u
        LEFT JOIN organisations o ON o.id = u.org_id
        LEFT JOIN org_settings s ON s.org_id = u.org_id
       WHERE u.id = ${claims.sub}
       LIMIT 1
    `) as SessionRow[]
    row = rows.at(0)
  } catch (err) {
    // Fail closed: if we cannot confirm the account is active, deny.
    log.error('session lookup failed', { err })
    return { ok: false, reason: 'unavailable' }
  }
  if (!row || row.is_active === false || row.org_id !== claims.org) return { ok: false, reason: 'inactive' }
  // Suspension wins over the trial: a suspended org never reaches the read-only check.
  if (row.org_status === 'suspended') return { ok: false, reason: 'suspended' }
  if ((row.token_version ?? 0) !== claims.tv) return { ok: false, reason: 'revoked' }

  const permissions = new Set(strings(row.perms))
  const roleSlugs = new Set(strings(row.slugs))
  if (row.is_operator) {
    for (const p of PLATFORM_PERMISSIONS) permissions.add(p)
    roleSlugs.add('platform_operator')
  }
  return {
    ok: true,
    principal: {
      kind: 'user',
      sub: claims.sub,
      userId: claims.sub,
      org: claims.org,
      email: claims.email,
      org_region: orgRegion(claims.org_region),
      permissions,
      roleSlugs,
      isOperator: row.is_operator,
      locale: row.locale,
      market: row.market === 'cn' ? 'cn' : row.market === 'global' ? 'global' : null,
      // A demo-button token stays read-only even if the organisation stops being the demo.
      readOnly: readOnlyState(row.plan, row.trial_ends_at, row.public_demo === true || claims.demo),
      session: claims,
    },
  }
}

interface ApiKeyRow {
  id: string
  org_id: string
  scopes: unknown
  expires_at: string | Date | null
  plan: string | null
  trial_ends_at: string | null
  public_demo: boolean | null
  org_status: string | null
  region: string | null
  market: string | null
}

async function authenticateApiKey(raw: string): Promise<AuthResult> {
  const hash = crypto.createHash('sha256').update(raw).digest('hex')
  let row: ApiKeyRow | undefined
  try {
    const sql = getDb()
    const rows = (await sql`
      SELECT k.id, k.org_id, k.scopes, k.expires_at, o.plan, to_jsonb(o)->>'trial_ends_at' AS trial_ends_at,
             COALESCE((to_jsonb(o)->>'is_public_demo')::boolean, false) AS public_demo,
             o.status AS org_status, o.region, s.market
        FROM api_keys k
        JOIN organisations o ON o.id = k.org_id
        LEFT JOIN org_settings s ON s.org_id = k.org_id
       WHERE k.token_hash = ${hash} AND k.is_active = true
       LIMIT 1
    `) as ApiKeyRow[]
    row = rows.at(0)
    if (row) {
      // Never block the request on bookkeeping.
      void sql`UPDATE api_keys SET last_used_at = now() WHERE id = ${row.id}`.catch(() => undefined)
    }
  } catch (err) {
    log.error('api key lookup failed', { err })
    return { ok: false, reason: 'unavailable' }
  }
  if (!row) return { ok: false, reason: 'invalid' }
  if (row.expires_at && new Date(row.expires_at) < new Date()) return { ok: false, reason: 'invalid' }
  if (row.org_status === 'suspended') return { ok: false, reason: 'suspended' }
  const scopes = Array.isArray(row.scopes) ? row.scopes.filter((s): s is string => typeof s === 'string') : []
  return {
    ok: true,
    principal: {
      kind: 'api_key',
      sub: `apikey:${row.id}`,
      userId: null,
      org: row.org_id,
      email: `apikey:${row.id}`,
      org_region: orgRegion(row.region),
      permissions: new Set(scopes),
      roleSlugs: new Set(['api_key']),
      isOperator: false,
      locale: null,
      market: row.market === 'cn' ? 'cn' : row.market === 'global' ? 'global' : null,
      readOnly: readOnlyState(row.plan, row.trial_ends_at, row.public_demo === true),
      session: null,
    },
  }
}

/**
 * Authenticate a request. `apiKeys: false` refuses API keys (routes that act
 * as a person: profile, MFA, preferences, …).
 */
export async function authenticate(
  req: Pick<VercelRequest, 'headers'>,
  opts: { apiKeys: boolean },
): Promise<AuthResult> {
  const raw = bearerOf(req)
  if (!raw) return { ok: false, reason: 'missing' }
  if (raw.startsWith(API_KEY_PREFIX)) return opts.apiKeys ? authenticateApiKey(raw) : { ok: false, reason: 'invalid' }
  return authenticateSession(raw)
}

// ─── Read-only gates: expired trials and the public demo ──────────────────

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export interface AllowEntry {
  path: string
  prefix?: boolean
  /** Only these methods (default: every mutation on the path). */
  methods?: readonly string[]
  why: string
}

/**
 * Mutations an expired-trial organisation may still make. Everything else
 * that writes answers 402 `trial_expired`; every read keeps working.
 */
export const READ_ONLY_ALLOWLIST: ReadonlyArray<AllowEntry> = [
  {
    path: '/api/auth/',
    prefix: true,
    why: 'Sign-in, sign-out, MFA and password changes: account security must always work.',
  },
  { path: '/api/billing', why: 'Requesting the full platform is the way out of read-only.' },
  {
    path: '/api/notifications',
    why: "Marking one's own notifications read is personal inbox state, not organisation data.",
  },
  { path: '/api/user-locale', why: 'Personal display-language preference.' },
  {
    path: '/api/liveblocks-auth',
    methods: ['POST'],
    why: 'Live-collaboration room token: a read-only session gets read-only room access (api/liveblocks-auth.ts).',
  },
  {
    path: '/api/support-access',
    why: 'The admin can approve Nexus support access so staff can help while the organisation is converted.',
  },
]

/**
 * Mutations a public-demo session may make: far narrower than the trial list,
 * because every visitor shares the same personas. Signing out of this device
 * needs no request at all (the browser drops its token), so the entries are
 * the token refresh and the read-only live-collaboration room token. Refused on purpose, among everything else: signing out
 * everywhere (it would bump the shared persona's token_version and sign every
 * visitor out), password change and reset, MFA, profile and preferences,
 * invitations, API keys, SSO, share links, uploads, e-mail / SMS and the AI.
 * Public sign-in endpoints (login, the demo button itself) carry no session
 * and never reach this gate.
 */
export const DEMO_READ_ONLY_ALLOWLIST: ReadonlyArray<AllowEntry> = [
  {
    path: '/api/auth/refresh',
    methods: ['POST'],
    why: 'Keeps the 2-hour demo session alive while the visitor explores (capped at 12 hours).',
  },
  {
    path: '/api/liveblocks-auth',
    methods: ['POST'],
    why: 'Live-collaboration room token: a read-only session gets read-only room access (api/liveblocks-auth.ts).',
  },
]

/**
 * The one AI endpoint a public-demo visitor may call, and only when the
 * deployment opts in with PUBLIC_DEMO_AI=on: the read-only assistant
 * (api/ai/assistant.ts). It reads what the persona may read and writes no
 * organisation data; server/ai/session.ts puts it under a per-IP limit and a
 * daily token budget shared by all visitors. Off by default, so it is not an
 * entry of DEMO_READ_ONLY_ALLOWLIST.
 */
export const DEMO_AI_ASSISTANT_PATH = '/api/ai/assistant'

export function publicDemoAiEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PUBLIC_DEMO_AI?.trim().toLowerCase() === 'on'
}

function requestPath(req: { url?: string }): string {
  if (!req.url) return ''
  try {
    return new URL(req.url, 'http://nexus.invalid').pathname.replace(/\/+$/, '')
  } catch {
    return ''
  }
}

/**
 * True when this request may run against a read-only organisation: every
 * read, and the mutations on the allow-list for the reason (an expired trial
 * by default, or the public demo).
 */
export function allowedWhenReadOnly(
  req: { method?: string; url?: string },
  reason: ReadOnlyReason = 'trial_expired',
): boolean {
  const method = (req.method ?? 'GET').toUpperCase()
  if (READ_METHODS.has(method)) return true
  const path = requestPath(req)
  if (!path) return false
  if (reason === 'public_demo' && method === 'POST' && path === DEMO_AI_ASSISTANT_PATH && publicDemoAiEnabled())
    return true
  const list = reason === 'public_demo' ? DEMO_READ_ONLY_ALLOWLIST : READ_ONLY_ALLOWLIST
  return list.some(
    (a) => (a.prefix ? (path + '/').startsWith(a.path) : path === a.path) && (!a.methods || a.methods.includes(method)),
  )
}

/** Rows in platform_operators (Nexus staff) get the platform.* permissions. Never via a tenant role. */
export async function isPlatformOperator(userId: string): Promise<boolean> {
  if (!UUID_RE.test(userId)) return false
  const rows = (await getDb()`SELECT 1 FROM platform_operators WHERE user_id = ${userId} LIMIT 1`) as unknown[]
  return rows.length > 0
}
