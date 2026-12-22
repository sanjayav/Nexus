/**
 * Self-serve sign-up queries (control-plane database), used by
 * /api/auth/signup: pending verifications and the one-transaction creation
 * of the organisation and its first user. Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'
import type { PgQuery } from '../platform/pgSql.js'
import { tenantCreationQueries, type NewTenant } from '../tenancy/provision.js'

/** True when a user already has this (lower-cased) address. */
export async function signupEmailTaken(sql: Sql, email: string): Promise<boolean> {
  const rows = (await sql`SELECT 1 FROM users WHERE lower(email) = ${email} LIMIT 1`) as unknown[]
  return rows.length > 0
}

/** Supersede any open verification of the address and store the new one (one transaction). */
export async function startSignupVerification(
  sql: Sql,
  v: {
    id: string
    email: string
    codeHash: string
    payload: unknown
    ip: string | null
    ttlSeconds: number
  },
): Promise<void> {
  await sql.transaction([
    sql`UPDATE signup_verifications SET consumed_at = now() WHERE email = ${v.email} AND consumed_at IS NULL`,
    sql`INSERT INTO signup_verifications (id, email, code_hash, payload, ip, expires_at)
        VALUES (${v.id}, ${v.email}, ${v.codeHash}, ${JSON.stringify(v.payload)}::jsonb, ${v.ip},
                now() + make_interval(secs => ${v.ttlSeconds}::int))`,
  ])
}

/** Close a verification (its code could not be delivered). */
export async function consumeSignupVerification(sql: Sql, id: string): Promise<void> {
  await sql`UPDATE signup_verifications SET consumed_at = now() WHERE id = ${id}`
}

export interface SignupVerificationRow<P> {
  id: string
  email: string
  code_hash: string
  payload: P
  attempts: number
  send_count: number
  live: boolean
  resumable: boolean
  consumed: boolean
  since_last_send: number
}

/** A verification with its derived state; `payload` is parsed JSON. */
export async function loadSignupVerification<P>(
  sql: Sql,
  id: string,
  resumeHours: number,
): Promise<SignupVerificationRow<P> | null> {
  const rows = (await sql`
    SELECT id, email, code_hash, payload, attempts, send_count,
           (consumed_at IS NULL AND expires_at > now()) AS live,
           (consumed_at IS NULL AND created_at > now() - make_interval(hours => ${resumeHours}::int)) AS resumable,
           (consumed_at IS NOT NULL) AS consumed,
           EXTRACT(EPOCH FROM (now() - last_sent_at))::int AS since_last_send
    FROM signup_verifications WHERE id = ${id}
  `) as Array<SignupVerificationRow<P | string>>
  const r = rows.at(0)
  if (!r) return null
  return { ...r, payload: (typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload) as P }
}

/**
 * New code for an open verification, atomically: a second resend inside the
 * cooldown (or past the send limit) updates nothing and returns false.
 */
export async function rotateSignupCode(
  sql: Sql,
  v: {
    id: string
    codeHash: string
    ttlSeconds: number
    maxSends: number
    resendSeconds: number
  },
): Promise<boolean> {
  const rows = (await sql`
    UPDATE signup_verifications
       SET code_hash = ${v.codeHash}, attempts = 0, send_count = send_count + 1, last_sent_at = now(),
           expires_at = now() + make_interval(secs => ${v.ttlSeconds}::int)
     WHERE id = ${v.id} AND consumed_at IS NULL AND send_count < ${v.maxSends}
       AND last_sent_at <= now() - make_interval(secs => ${v.resendSeconds}::int)
     RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

/** Count one wrong code; the try reaching `maxAttempts` expires the code. Attempts used, or undefined once consumed. */
export async function countSignupCodeFailure(sql: Sql, id: string, maxAttempts: number): Promise<number | undefined> {
  const rows = (await sql`
    UPDATE signup_verifications
       SET attempts = attempts + 1,
           expires_at = CASE WHEN attempts + 1 >= ${maxAttempts} THEN now() ELSE expires_at END
     WHERE id = ${id} AND consumed_at IS NULL
     RETURNING attempts
  `) as Array<{ attempts: number }>
  return rows.at(0)?.attempts
}

export interface SelfServeAccount {
  verificationId: string
  maxAttempts: number
  tenant: NewTenant
  /** passwordHash is checked present by the caller before the code is accepted. */
  user: { id: string; email: string; name: string; passwordHash: string | undefined; locale: string }
}

/**
 * ONE transaction: consume the verification (a second or racing verify aborts
 * with `nexus_guard:signup_verification_used`), create the organisation exactly
 * like operator provisioning, the user as platform_admin with a membership of
 * the root entity, then the given audit inserts.
 */
export async function createSelfServeAccount(
  sql: Sql,
  a: SelfServeAccount,
  audit: Array<PgQuery<unknown>>,
): Promise<void> {
  const { tenant, user } = a
  await sql.transaction([
    sql`
      WITH c AS (
        UPDATE signup_verifications SET consumed_at = now(), payload = payload - 'passwordHash'
         WHERE id = ${a.verificationId} AND consumed_at IS NULL AND expires_at > now() AND attempts < ${a.maxAttempts}
        RETURNING id
      )
      SELECT nexus_guard((SELECT count(*) FROM c) = 1, 'signup_verification_used')
    `,
    ...tenantCreationQueries(sql, tenant),
    sql`INSERT INTO users (id, org_id, email, name, password_hash, locale, last_login)
        VALUES (${user.id}, ${tenant.orgId}, ${user.email}, ${user.name}, ${user.passwordHash}, ${user.locale}, now())`,
    sql`INSERT INTO user_roles (user_id, role_id)
        SELECT ${user.id}::uuid, r.id FROM roles r WHERE r.org_id = ${tenant.orgId} AND r.slug = 'platform_admin'`,
    sql`INSERT INTO org_members (org_id, user_id, entity_id, email, name, role)
        VALUES (${tenant.orgId}, ${user.id}, ${tenant.rootEntityId}, ${user.email}, ${user.name}, 'platform_admin')`,
    ...audit,
  ])
}
