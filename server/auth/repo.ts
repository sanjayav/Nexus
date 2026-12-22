/**
 * Identity queries (control-plane database): users, MFA rows, password
 * resets, phone codes, SSO connections. Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'

export interface LoginUserRow {
  id: string
  org_id: string
  email: string
  password_hash: string | null
  is_active: boolean | null
  org_region: string | null
  org_status: string | null
}

export async function findUserByEmail(sql: Sql, email: string): Promise<LoginUserRow | undefined> {
  const rows = (await sql`
    SELECT u.id, u.org_id, u.email, u.password_hash, u.is_active, o.region AS org_region, o.status AS org_status
      FROM users u LEFT JOIN organisations o ON o.id = u.org_id
     WHERE u.email = ${email}
     LIMIT 1
  `) as LoginUserRow[]
  return rows.at(0)
}

export interface UserOrgRow {
  id: string
  org_id: string
  email: string
  is_active: boolean | null
  org_region: string | null
  org_status: string | null
}

export async function findUserById(sql: Sql, userId: string): Promise<UserOrgRow | undefined> {
  const rows = (await sql`
    SELECT u.id, u.org_id, u.email, u.is_active, o.region AS org_region, o.status AS org_status
      FROM users u LEFT JOIN organisations o ON o.id = u.org_id
     WHERE u.id = ${userId}
     LIMIT 1
  `) as UserOrgRow[]
  return rows.at(0)
}

export async function passwordHashOf(sql: Sql, userId: string): Promise<string | null | undefined> {
  const rows = (await sql`SELECT password_hash FROM users WHERE id = ${userId} LIMIT 1`) as Array<{
    password_hash: string | null
  }>
  return rows[0]?.password_hash
}

export async function touchLastLogin(sql: Sql, userId: string): Promise<void> {
  await sql`UPDATE users SET last_login = now() WHERE id = ${userId}`
}

export interface MfaRow {
  secret_enc: string
  enabled: boolean
  last_used_at: string | null
}

export async function mfaRowOf(sql: Sql, userId: string): Promise<MfaRow | undefined> {
  const rows =
    (await sql`SELECT secret_enc, enabled, last_used_at FROM user_mfa WHERE user_id = ${userId} LIMIT 1`) as MfaRow[]
  return rows.at(0)
}

export async function mfaEnabled(sql: Sql, userId: string): Promise<boolean> {
  return (await mfaRowOf(sql, userId))?.enabled === true
}

export interface PasswordResetRow {
  id: string
  user_id: string
  expires_at: string | Date
  used_at: string | Date | null
}

export async function findPasswordReset(sql: Sql, tokenHash: string): Promise<PasswordResetRow | undefined> {
  const rows = (await sql`
    SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ${tokenHash} LIMIT 1
  `) as PasswordResetRow[]
  return rows.at(0)
}

export interface ResetCandidateRow {
  id: string
  org_id: string | null
  name: string
  email: string
  password_hash: string | null
  locale: string | null
}

export async function findResetCandidate(sql: Sql, email: string): Promise<ResetCandidateRow | undefined> {
  const rows = (await sql`
    SELECT id, org_id, name, email, password_hash, to_jsonb(users) ->> 'locale' AS locale
      FROM users WHERE email = ${email} AND is_active IS NOT FALSE LIMIT 1
  `) as ResetCandidateRow[]
  return rows.at(0)
}

// ── Phone sign-in codes (POST /api/auth/otp) ────────────────────────────────

/** Seconds since the newest code for a number was issued, or undefined when none was. */
export async function lastPhoneCodeAge(sql: Sql, phone: string): Promise<number | undefined> {
  const rows = (await sql`
    SELECT EXTRACT(EPOCH FROM (now() - created_at))::int AS age
      FROM auth_phone_codes WHERE phone = ${phone}
     ORDER BY created_at DESC LIMIT 1
  `) as Array<{ age: number }>
  return rows.at(0)?.age
}

/** Active user with this phone number in an active organisation. */
export async function findActivePhoneUser(
  sql: Sql,
  phone: string,
): Promise<{ id: string; org_id: string } | undefined> {
  const rows = (await sql`
    SELECT u.id, u.org_id FROM users u
      JOIN organisations o ON o.id = u.org_id
     WHERE u.phone = ${phone} AND u.is_active = true
       AND COALESCE(to_jsonb(o)->>'status', 'active') = 'active'
     LIMIT 1
  `) as Array<{ id: string; org_id: string }>
  return rows.at(0)
}

/** Burn every open code of the number and store the new one (one transaction). */
export async function replacePhoneCode(
  sql: Sql,
  c: {
    phone: string
    userId: string | null
    codeHash: string
    provider: string
    ttlSeconds: number
    ip: string | null
  },
): Promise<void> {
  await sql.transaction((tx) => [
    tx`UPDATE auth_phone_codes SET consumed_at = now() WHERE phone = ${c.phone} AND consumed_at IS NULL`,
    tx`INSERT INTO auth_phone_codes (phone, user_id, code_hash, provider, expires_at, ip_address)
       VALUES (${c.phone}, ${c.userId}, ${c.codeHash}, ${c.provider},
               now() + ${c.ttlSeconds}::int * interval '1 second', ${c.ip})`,
  ])
}

export interface PhoneCodeRow {
  id: string
  user_id: string | null
  code_hash: string
  attempts: number
}

/** The newest live (unconsumed, unexpired) code of a number. */
export async function findLivePhoneCode(sql: Sql, phone: string): Promise<PhoneCodeRow | undefined> {
  const rows = (await sql`
    SELECT id, user_id, code_hash, attempts FROM auth_phone_codes
     WHERE phone = ${phone} AND consumed_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1
  `) as PhoneCodeRow[]
  return rows.at(0)
}

/**
 * Count one wrong try atomically; the try that reaches `maxAttempts` burns the
 * code. Returns the attempts now used, or undefined when the code was already consumed.
 */
export async function countPhoneCodeFailure(sql: Sql, id: string, maxAttempts: number): Promise<number | undefined> {
  const rows = (await sql`
    UPDATE auth_phone_codes
       SET attempts = attempts + 1,
           consumed_at = CASE WHEN attempts + 1 >= ${maxAttempts} THEN now() ELSE consumed_at END
     WHERE id = ${id} AND consumed_at IS NULL
     RETURNING attempts
  `) as Array<{ attempts: number }>
  return rows.at(0)?.attempts
}

/** Consume a code exactly once; false when a parallel verify got there first. */
export async function consumePhoneCode(sql: Sql, id: string): Promise<boolean> {
  const rows = (await sql`
    UPDATE auth_phone_codes SET consumed_at = now()
     WHERE id = ${id} AND consumed_at IS NULL RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export interface PhoneSignInUserRow {
  id: string
  org_id: string
  email: string
  is_active: boolean
  region: string | null
  org_status: string
}

/** The user a verified code signs in (still holding that number). */
export async function findPhoneSignInUser(
  sql: Sql,
  userId: string,
  phone: string,
): Promise<PhoneSignInUserRow | undefined> {
  const rows = (await sql`
    SELECT u.id, u.org_id, u.email, u.is_active, o.region,
           COALESCE(to_jsonb(o)->>'status', 'active') AS org_status
      FROM users u JOIN organisations o ON o.id = u.org_id
     WHERE u.id = ${userId} AND u.phone = ${phone}
  `) as PhoneSignInUserRow[]
  return rows.at(0)
}

// ── SCIM users (/api/scim/v2/Users) ─────────────────────────────────────────

export interface ScimUserDbRow {
  id: string
  email: string
  name: string
  is_active: boolean
  external_id: string | null
  created_at: string
}

export async function scimUsersByEmail(sql: Sql, orgId: string, email: string): Promise<ScimUserDbRow[]> {
  return (await sql`
    SELECT id, email, name, is_active, external_id, created_at FROM users
    WHERE org_id = ${orgId} AND lower(email) = lower(${email})
    ORDER BY created_at ASC
  `) as ScimUserDbRow[]
}

export async function scimUsersByExternalId(sql: Sql, orgId: string, externalId: string): Promise<ScimUserDbRow[]> {
  return (await sql`
    SELECT id, email, name, is_active, external_id, created_at FROM users
    WHERE org_id = ${orgId} AND external_id = ${externalId}
    ORDER BY created_at ASC
  `) as ScimUserDbRow[]
}

export async function countOrgUsers(sql: Sql, orgId: string): Promise<number> {
  const rows = (await sql`SELECT COUNT(*)::int AS c FROM users WHERE org_id = ${orgId}`) as Array<{ c: number }>
  return rows[0]?.c ?? 0
}

export async function scimUsersPage(sql: Sql, orgId: string, limit: number, offset: number): Promise<ScimUserDbRow[]> {
  return (await sql`
    SELECT id, email, name, is_active, external_id, created_at FROM users
    WHERE org_id = ${orgId}
    ORDER BY created_at ASC
    LIMIT ${limit} OFFSET ${offset}
  `) as ScimUserDbRow[]
}

/** Create a SCIM-managed user and give them the organisation's default SCIM role when it exists. */
export async function createScimUser(
  sql: Sql,
  u: {
    orgId: string
    email: string
    name: string
    passwordHash: string
    active: boolean
    externalId: string | null
    defaultRoleSlug: string
  },
): Promise<ScimUserDbRow> {
  const created = (await sql`
    INSERT INTO users (org_id, email, name, password_hash, is_active, external_id, scim_managed)
    VALUES (${u.orgId}, ${u.email}, ${u.name}, ${u.passwordHash}, ${u.active}, ${u.externalId}, true)
    RETURNING id, email, name, is_active, external_id, created_at
  `) as ScimUserDbRow[]
  const user = firstRow(created, 'INSERT INTO users (SCIM)')
  const roleRows = (await sql`
    SELECT id FROM roles WHERE org_id = ${u.orgId} AND slug = ${u.defaultRoleSlug} LIMIT 1
  `) as Array<{ id: string }>
  const role = roleRows[0]
  if (role) {
    await sql`INSERT INTO user_roles (user_id, role_id) VALUES (${user.id}, ${role.id}) ON CONFLICT DO NOTHING`
  }
  return user
}

export async function findScimUser(sql: Sql, orgId: string, id: string): Promise<ScimUserDbRow | null> {
  const rows = (await sql`
    SELECT id, email, name, is_active, external_id, created_at FROM users
    WHERE id = ${id} AND org_id = ${orgId}
  `) as ScimUserDbRow[]
  return rows[0] ?? null
}

export async function updateScimUser(
  sql: Sql,
  orgId: string,
  id: string,
  u: {
    email: string
    name: string
    active: boolean
    externalId: string | null
  },
): Promise<ScimUserDbRow | undefined> {
  const rows = (await sql`
    UPDATE users
    SET email = ${u.email}, name = ${u.name}, is_active = ${u.active}, external_id = ${u.externalId}
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING id, email, name, is_active, external_id, created_at
  `) as ScimUserDbRow[]
  return rows[0]
}

export async function deactivateScimUser(sql: Sql, orgId: string, id: string): Promise<void> {
  await sql`UPDATE users SET is_active = false WHERE id = ${id} AND org_id = ${orgId}`
}

// ── SSO connection of an organisation (/api/admin/sso) ──────────────────────

export interface SsoConnectionRow {
  id: string
  org_id: string
  provider: string
  connection_id: string
  domain: string | null
  is_active: boolean
  auto_provision: boolean
  default_role_slug: string
  created_at: string
  updated_at: string
}

export async function ssoConnectionOfOrg(sql: Sql, orgId: string): Promise<SsoConnectionRow | null> {
  const rows = (await sql`
    SELECT id, org_id, provider, connection_id, domain, is_active, auto_provision,
           default_role_slug, created_at, updated_at
    FROM sso_connections
    WHERE org_id = ${orgId}
    LIMIT 1
  `) as SsoConnectionRow[]
  return rows[0] ?? null
}

/**
 * True when another organisation already holds this WorkOS connection id or
 * e-mail domain. One connection and one domain belong to one tenant, so no
 * tenant can squat on another's IdP or addresses.
 */
export async function ssoConnectionClaimedElsewhere(
  sql: Sql,
  orgId: string,
  connectionId: string,
  domain: string | null,
): Promise<boolean> {
  const rows = (await sql`
    SELECT 1 FROM sso_connections
     WHERE org_id <> ${orgId}
       AND (connection_id = ${connectionId} OR (${domain}::text IS NOT NULL AND lower(domain) = ${domain}))
     LIMIT 1
  `) as unknown[]
  return rows.length > 0
}

export async function upsertSsoConnection(
  sql: Sql,
  orgId: string,
  c: {
    connectionId: string
    domain: string | null
    isActive: boolean
    autoProvision: boolean
    defaultRoleSlug: string
  },
): Promise<SsoConnectionRow> {
  const rows = (await sql`
    INSERT INTO sso_connections (org_id, provider, connection_id, domain, is_active, auto_provision, default_role_slug, updated_at)
    VALUES (${orgId}, 'workos', ${c.connectionId}, ${c.domain}, ${c.isActive},
            ${c.autoProvision}, ${c.defaultRoleSlug}, now())
    ON CONFLICT (org_id) DO UPDATE SET
      connection_id = EXCLUDED.connection_id,
      domain = EXCLUDED.domain,
      is_active = EXCLUDED.is_active,
      auto_provision = EXCLUDED.auto_provision,
      default_role_slug = EXCLUDED.default_role_slug,
      updated_at = now()
    RETURNING id, org_id, provider, connection_id, domain, is_active, auto_provision,
              default_role_slug, created_at, updated_at
  `) as SsoConnectionRow[]
  return firstRow(rows, 'upsert sso_connections')
}

export async function deleteSsoConnection(sql: Sql, orgId: string): Promise<void> {
  await sql`DELETE FROM sso_connections WHERE org_id = ${orgId}`
}

// ── Language preference (/api/user-locale) ──────────────────────────────────

/** Store (or clear) the user's language; false when the user is not in that organisation. */
export async function setUserLocale(sql: Sql, userId: string, orgId: string, locale: string | null): Promise<boolean> {
  const rows = (await sql`
    UPDATE users SET locale = ${locale}
    WHERE id = ${userId} AND org_id = ${orgId}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}
