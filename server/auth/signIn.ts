/**
 * The last step of every sign-in method (password, phone code, SSO, MFA,
 * invitation, sign-up): either an MFA challenge or a session.
 *
 * Response contract (unchanged apart from the additive `expiresAt`):
 *   { mfaRequired: true, tempToken }                 — post tempToken + code to /api/auth/mfa/verify
 *   { token, expiresAt, user: SessionUser }          — Bearer token (12 h), refresh via /api/auth/refresh
 */
import type { Sql } from '../platform/db.js'
import { orgRegion } from '../platform/db.js'
import { httpError } from '../http/errors.js'
import { audit } from '../platform/audit.js'
import { issueSession, signPurposeToken } from './tokens.js'
import { loadSessionUser, type SessionUser } from './sessionUser.js'
import { mfaEnabled, touchLastLogin } from './repo.js'

export type SignInResult =
  { mfaRequired: true; tempToken: string } | { token: string; expiresAt: string; user: SessionUser }

export interface SignInSubject {
  userId: string
  orgId: string
  email: string
  region: unknown
}

export async function mfaChallenge(s: SignInSubject): Promise<{ mfaRequired: true; tempToken: string }> {
  const tempToken = await signPurposeToken(
    { sub: s.userId, org: s.orgId, email: s.email, org_region: orgRegion(s.region), purpose: 'mfa' },
    '5m',
  )
  return { mfaRequired: true, tempToken }
}

/** Issue the session: last_login, audit `auth.login`, token stamped with token_version, session payload. */
export async function issueSignIn(
  sql: Sql,
  s: SignInSubject,
  opts: { ip: string | null; method: string; authAt?: number },
): Promise<{ token: string; expiresAt: string; user: SessionUser }> {
  await touchLastLogin(sql, s.userId)
  await audit({
    orgId: s.orgId,
    userId: s.userId,
    action: 'auth.login',
    resourceType: 'user',
    resourceId: s.userId,
    details: { method: opts.method, email: s.email },
    ip: opts.ip,
  })
  const session = await issueSession(
    sql,
    { sub: s.userId, org: s.orgId, email: s.email, org_region: orgRegion(s.region) },
    opts.authAt,
  )
  const user = await loadSessionUser(sql, s.userId)
  if (!user) throw httpError.unauthorized()
  return { token: session.token, expiresAt: session.expiresAt, user }
}

/** MFA challenge when the user has TOTP on, else the session. */
export async function completeSignIn(
  sql: Sql,
  s: SignInSubject,
  opts: { ip: string | null; method: string },
): Promise<SignInResult> {
  if (await mfaEnabled(sql, s.userId)) return mfaChallenge(s)
  return issueSignIn(sql, s, opts)
}
