/**
 * Signed tokens (HS256, JWT_SECRET).
 *
 * Session tokens: `typ: 'session'`, audience SESSION_AUD, 12 h lifetime.
 *   Claims: sub (user id), org, email, org_region, tv (users.token_version at
 *   issue), auth_at (epoch seconds of the original sign-in).
 *   - Every authenticated request compares `tv` with users.token_version
 *     (server/auth/principal.ts), so "sign out everywhere", a password reset
 *     or a password change revokes every outstanding session at once.
 *   - POST /api/auth/refresh exchanges a still-valid session token for a new
 *     12 h one (same auth_at). After SESSION_MAX_AGE_SECONDS since auth_at the
 *     refresh is refused and the user signs in again.
 *
 * Demo sessions (the public demo, api/auth/demo.ts) carry `demo: true`, live
 * DEMO_SESSION_TTL_SECONDS and refresh only up to DEMO_SESSION_MAX_AGE_SECONDS
 * after the click. The claim keeps a session read-only even if the
 * organisation stops being the public demo (server/auth/principal.ts).
 *
 * Purpose tokens: `typ: 'purpose'` + a purpose-specific audience (MFA
 * challenge, file tickets, …). verifySessionJwt accepts ONLY session tokens,
 * so a pre-MFA token can never act as a session.
 *
 * JWT_SECRET is read at sign / verify time (not at import) so a missing
 * secret answers a clear 503 instead of crashing every function.
 */
import { jwtVerify, SignJWT } from 'jose'
import { parseRegion, type Region } from '../../shared/regions.js'
import type { Sql } from '../platform/db.js'

export const TOKEN_ISSUER = 'nexus'
export const SESSION_AUD = 'nexus:session'
/** Access-token lifetime. */
export const SESSION_TTL_SECONDS = 12 * 60 * 60
/** Longest a session may be kept alive by refreshing before a fresh sign-in is required. */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60
/** Lifetime of a public-demo session token (api/auth/demo.ts). */
export const DEMO_SESSION_TTL_SECONDS = 2 * 60 * 60
/** A demo session may be refreshed for this long after the visitor chose a persona. */
export const DEMO_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60

const purposeAud = (purpose: string) => `nexus:purpose:${purpose}`

export class SecretMissingError extends Error {
  constructor() {
    super('JWT_SECRET env var is missing or too short (need ≥32 chars). Generate one with: openssl rand -hex 32')
    this.name = 'SecretMissingError'
  }
}

export function getSecret(): Uint8Array {
  const raw = process.env.JWT_SECRET
  if (!raw || raw.length < 32) throw new SecretMissingError()
  return new TextEncoder().encode(raw)
}

export interface TokenPayload {
  /** User id. */
  sub: string
  /** Organisation id. */
  org: string
  /** May be '' for users provisioned without email (WeCom / DingTalk / phone). */
  email: string
  /** Data-residency region of the org; absent on old tokens → the primary region. */
  org_region?: Region
}

export interface SessionClaims extends TokenPayload {
  /** users.token_version when the token was issued. */
  tv: number
  /** Epoch seconds of the original sign-in (kept across refreshes). */
  authAt: number
  /** Epoch seconds when this token expires. */
  exp: number
  /** Issued by the public-demo button (api/auth/demo.ts): read-only, short-lived. */
  demo: boolean
}

export interface SignedSession {
  token: string
  /** ISO time the access token expires; refresh before then. */
  expiresAt: string
}

type SessionPayload = TokenPayload & { tv?: number; authAt?: number; demo?: boolean }

/** Sign a session token. Prefer issueSession(), which stamps the user's current token_version. */
export async function signToken(payload: SessionPayload): Promise<string> {
  return (await signSession(payload)).token
}

export async function signSession(payload: SessionPayload): Promise<SignedSession> {
  const now = Math.floor(Date.now() / 1000)
  const exp = now + (payload.demo ? DEMO_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS)
  const { sub, org, email, org_region } = payload
  const token = await new SignJWT({
    sub,
    org,
    email,
    org_region,
    typ: 'session',
    tv: payload.tv ?? 0,
    auth_at: payload.authAt ?? now,
    ...(payload.demo ? { demo: true } : {}),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(TOKEN_ISSUER)
    .setAudience(SESSION_AUD)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(getSecret())
  return { token, expiresAt: new Date(exp * 1000).toISOString() }
}

/**
 * Issue a session for a user who just proved who they are (password, MFA,
 * OTP, SSO, sign-up, invitation). Reads users.token_version so the token
 * survives the revocation check.
 */
export async function issueSession(
  sql: Sql,
  payload: TokenPayload,
  authAt?: number,
  opts: { demo?: boolean } = {},
): Promise<SignedSession> {
  const rows = (await sql`SELECT token_version FROM users WHERE id = ${payload.sub} LIMIT 1`) as Array<{
    token_version: number | null
  }>
  return signSession({ ...payload, tv: rows.at(0)?.token_version ?? 0, authAt, demo: opts.demo })
}

/** Longest a session may be refreshed after its sign-in (demo sessions are shorter). */
export function sessionMaxAgeSeconds(claims: Pick<SessionClaims, 'demo'>): number {
  return claims.demo ? DEMO_SESSION_MAX_AGE_SECONDS : SESSION_MAX_AGE_SECONDS
}

/** Revoke every session of a user (sign out everywhere, password reset / change). */
export async function revokeSessions(sql: Sql, userId: string): Promise<void> {
  await sql`UPDATE users SET token_version = token_version + 1 WHERE id = ${userId}`
}

/**
 * Pure claim check for a bearer string: signature, issuer, audience, expiry,
 * `typ === 'session'` and no `purpose`. No DB access (see principal.ts).
 */
export async function verifySessionJwt(raw: string): Promise<SessionClaims | null> {
  let secret: Uint8Array
  try {
    secret = getSecret()
  } catch {
    return null
  }
  try {
    const { payload } = await jwtVerify(raw, secret, {
      issuer: TOKEN_ISSUER,
      audience: SESSION_AUD,
      algorithms: ['HS256'],
    })
    const p = payload as Record<string, unknown>
    if (p.typ !== 'session' || p.purpose !== undefined) return null
    if (typeof p.sub !== 'string' || typeof p.org !== 'string') return null
    const iat = typeof p.iat === 'number' ? p.iat : 0
    return {
      sub: p.sub,
      org: p.org,
      email: typeof p.email === 'string' ? p.email : '',
      org_region: parseRegion(p.org_region),
      tv: typeof p.tv === 'number' && Number.isInteger(p.tv) ? p.tv : 0,
      authAt: typeof p.auth_at === 'number' ? p.auth_at : iat,
      exp: typeof p.exp === 'number' ? p.exp : 0,
      demo: p.demo === true,
    }
  } catch {
    return null
  }
}

/**
 * Short-lived purpose-scoped JWT (MFA challenge, …). Verify with
 * verifyPurposeToken(), which asserts the purpose, so a session JWT cannot be
 * replayed against an MFA step and vice versa.
 */
export async function signPurposeToken(
  payload: { sub: string; org: string; email: string; org_region?: Region; purpose: string } & Record<string, unknown>,
  ttl = '5m',
): Promise<string> {
  return new SignJWT({ ...payload, typ: 'purpose' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(TOKEN_ISSUER)
    .setAudience(purposeAud(payload.purpose))
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(getSecret())
}

export async function verifyPurposeToken(
  rawToken: string,
  expectedPurpose: string,
): Promise<(TokenPayload & { purpose: string } & Record<string, unknown>) | null> {
  let secret: Uint8Array
  try {
    secret = getSecret()
  } catch {
    return null
  }
  try {
    const { payload } = await jwtVerify(rawToken, secret, {
      issuer: TOKEN_ISSUER,
      audience: purposeAud(expectedPurpose),
      algorithms: ['HS256'],
    })
    const p = payload as Record<string, unknown>
    if (p.typ !== 'purpose' || p.purpose !== expectedPurpose) return null
    if (typeof p.sub !== 'string' || typeof p.org !== 'string') return null
    return {
      ...p,
      sub: p.sub,
      org: p.org,
      email: typeof p.email === 'string' ? p.email : '',
      org_region: parseRegion(p.org_region),
      purpose: expectedPurpose,
    }
  } catch {
    return null
  }
}
