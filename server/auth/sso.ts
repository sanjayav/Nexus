/**
 * Enterprise SSO through WorkOS.
 *
 * Env: WORKOS_API_KEY, WORKOS_CLIENT_ID, optional WORKOS_REDIRECT_URI
 * (default `${APP_BASE_URL}/api/auth/sso/callback`). Without the key and
 * client id the SSO endpoints answer 503 sso_not_configured and discovery
 * reports no SSO, so the login page keeps the password form.
 *
 * The OAuth `state` is a 10-minute HS256 JWT (audience nexus:sso-state)
 * carrying the connection id and the SHA-256 of a random nonce that lives in
 * an HttpOnly cookie of the browser that started the sign-in
 * (ssoExchange.ts SSO_STATE_COOKIE): a callback URL replayed into another
 * browser is refused, so nobody can be signed into someone else's account.
 * The callback also requires the IdP profile to come from the connection the
 * state names.
 */
import crypto from 'node:crypto'
import { WorkOS } from '@workos-inc/node'
import { SignJWT, jwtVerify } from 'jose'
import { httpError } from '../http/errors.js'
import { appBaseUrl } from '../platform/appUrl.js'
import { TOKEN_ISSUER, getSecret } from './tokens.js'
import type { Sql } from '../platform/db.js'
import { canonicalRoleSlug } from '../../shared/access/index.js'
import type { SignInSubject } from './signIn.js'

let client: WorkOS | null = null

/** The WorkOS client, or null when SSO is not configured. */
export function getWorkOS(): WorkOS | null {
  const key = process.env.WORKOS_API_KEY
  if (!key) return null
  client ??= new WorkOS(key)
  return client
}

/** WorkOS client and OAuth client id; throws 503 sso_not_configured. */
export function requireSso(): { workos: WorkOS; clientId: string } {
  const workos = getWorkOS()
  const clientId = process.env.WORKOS_CLIENT_ID
  if (!workos || !clientId) throw httpError.unavailable('sso_not_configured')
  return { workos, clientId }
}

export function ssoRedirectUri(): string {
  return process.env.WORKOS_REDIRECT_URI ?? `${appBaseUrl()}/api/auth/sso/callback`
}

const STATE_AUD = 'nexus:sso-state'

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('base64url')

/** A fresh nonce (for the state cookie) and the signed state that is bound to it. */
export async function newSsoState(connectionId: string): Promise<{ state: string; nonce: string }> {
  const nonce = crypto.randomBytes(32).toString('base64url')
  return { nonce, state: await signSsoState(connectionId, nonce) }
}

async function signSsoState(connectionId: string, nonce: string): Promise<string> {
  return new SignJWT({ connectionId, nonceHash: sha256(nonce) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(TOKEN_ISSUER)
    .setAudience(STATE_AUD)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(getSecret())
}

/** The connection a state names, if it is valid and was issued to the browser holding `nonce`. */
export async function verifySsoState(token: string, nonce: string | null): Promise<{ connectionId: string } | null> {
  if (!nonce) return null
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      issuer: TOKEN_ISSUER,
      audience: STATE_AUD,
      algorithms: ['HS256'],
    })
    if (typeof payload.connectionId !== 'string' || typeof payload.nonceHash !== 'string') return null
    const expected = Buffer.from(payload.nonceHash)
    const actual = Buffer.from(sha256(nonce))
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null
    return { connectionId: payload.connectionId }
  } catch {
    return null
  }
}

/** Domain part of an email address, lower-cased; '' when there is none. */
export function emailDomain(address: string): string {
  const at = address.lastIndexOf('@')
  return at < 0
    ? ''
    : address
        .slice(at + 1)
        .trim()
        .toLowerCase()
}

export interface SsoConnectionSummary {
  connectionId: string
  provider: string
}

/** Active connection for an email domain. */
export async function connectionForDomain(sql: Sql, domain: string): Promise<SsoConnectionSummary | undefined> {
  const row = (
    (await sql`
    SELECT connection_id, provider FROM sso_connections WHERE lower(domain) = ${domain} AND is_active = true ORDER BY created_at, id LIMIT 1
  `) as Array<{ connection_id: string; provider: string }>
  ).at(0)
  return row && { connectionId: row.connection_id, provider: row.provider }
}

/** Active connection of an organisation. */
export async function connectionForOrg(sql: Sql, orgId: string): Promise<SsoConnectionSummary | undefined> {
  const row = (
    (await sql`
    SELECT connection_id, provider FROM sso_connections WHERE org_id = ${orgId} AND is_active = true LIMIT 1
  `) as Array<{ connection_id: string; provider: string }>
  ).at(0)
  return row && { connectionId: row.connection_id, provider: row.provider }
}

/** The IdP profile WorkOS returns; `connectionId` is the connection that authenticated it. */
export interface SsoProfile {
  connectionId: string
  email: string
  firstName?: string | null
  lastName?: string | null
}

/**
 * The Nexus user an IdP assertion signs in. A tenant's IdP signs in only that
 * tenant's users; unknown users are created when the connection
 * auto-provisions (empty password hash, the connection's default role, never
 * platform_admin).
 * 403 sso_connection_mismatch · sso_connection_unknown · tenant_suspended · sso_wrong_organisation ·
 * account_deactivated · sso_provisioning_disabled
 */
export async function resolveSsoUser(sql: Sql, connectionId: string, profile: SsoProfile): Promise<SignInSubject> {
  // The assertion must come from the IdP of the connection the state names:
  // another tenant's IdP can never sign in this tenant's users.
  if (profile.connectionId !== connectionId) throw httpError.forbidden('sso_connection_mismatch')
  const conn = (
    (await sql`
    SELECT c.org_id, c.auto_provision, c.default_role_slug, o.region, COALESCE(o.status, 'active') AS org_status
      FROM sso_connections c JOIN organisations o ON o.id = c.org_id
     WHERE c.connection_id = ${connectionId} AND c.is_active = true
     ORDER BY c.created_at, c.id
     LIMIT 1
  `) as Array<{
      org_id: string
      auto_provision: boolean
      default_role_slug: string
      region: string | null
      org_status: string
    }>
  ).at(0)
  if (!conn) throw httpError.forbidden('sso_connection_unknown')
  if (conn.org_status === 'suspended') throw httpError.forbidden('tenant_suspended')

  const email = profile.email.toLowerCase().trim()
  const name = `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || email
  const existing = (
    (await sql`
    SELECT id, org_id, email, is_active FROM users WHERE email = ${email} LIMIT 1
  `) as Array<{ id: string; org_id: string; email: string; is_active: boolean | null }>
  ).at(0)
  if (existing) {
    // An assertion for an address of another organisation never becomes a session here.
    if (existing.org_id !== conn.org_id) throw httpError.forbidden('sso_wrong_organisation')
    if (existing.is_active === false) throw httpError.forbidden('account_deactivated')
    return { userId: existing.id, orgId: existing.org_id, email: existing.email, region: conn.region }
  }
  if (!conn.auto_provision) throw httpError.forbidden('sso_provisioning_disabled')
  const roleSlug = canonicalRoleSlug(conn.default_role_slug) ?? conn.default_role_slug
  const created = (
    (await sql`
    WITH u AS (
      INSERT INTO users (org_id, email, name, password_hash)
      VALUES (${conn.org_id}, ${email}, ${name}, '')
      RETURNING id, org_id, email
    ), r AS (
      INSERT INTO user_roles (user_id, role_id)
      SELECT u.id, roles.id FROM u, roles
       WHERE roles.org_id = ${conn.org_id} AND roles.slug = ${roleSlug} AND roles.slug <> 'platform_admin'
       LIMIT 1
      ON CONFLICT DO NOTHING
    )
    SELECT id, org_id, email FROM u
  `) as Array<{ id: string; org_id: string; email: string }>
  ).at(0)
  if (!created) throw httpError.conflict()
  return { userId: created.id, orgId: created.org_id, email: created.email, region: conn.region }
}
