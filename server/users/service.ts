/**
 * Organisation users: listing, direct creation, profile / role / status
 * changes and deactivation (api/users/index.ts). Every role grant goes
 * through server/access/grants.ts (tenant-owned roles only, never above the caller's
 * rank or permissions, never on yourself).
 */
import * as bcrypt from 'bcryptjs'
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'
import type { Principal } from '../auth/principal.js'
import { httpError } from '../http/errors.js'
import { audit } from '../platform/audit.js'
import { assertGrant, checkRoleGrant, checkTargetRank } from '../access/grants.js'
import { primaryRole } from '../../shared/access/index.js'

export interface UserRoleRef {
  id: string
  name: string
  slug: string
}

export interface OrgUser {
  id: string
  email: string
  name: string
  avatar_url: string | null
  is_active: boolean | null
  created_at: string | null
  last_login: string | null
  roles: UserRoleRef[]
}

interface UserRow extends Omit<OrgUser, 'roles'> {
  roles: Array<{ id: string | null; name: string | null; slug: string | null }> | null
}

const withRoles = (u: UserRow): OrgUser => ({
  ...u,
  roles: (u.roles ?? []).filter((r): r is UserRoleRef => r.id !== null),
})

/**
 * The organisation's people. Every member sees the directory (name, email,
 * avatar, status, roles — assignee pickers and @mentions need it); account
 * activity (`created_at`, `last_login`) only with `admin.users` (`full`).
 */
export async function listUsers(sql: Sql, orgId: string, opts: { full: boolean }): Promise<OrgUser[]> {
  const rows = (await sql`
    SELECT u.id, u.email, u.name, u.avatar_url, u.is_active, u.created_at, u.last_login,
           array_agg(DISTINCT jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug)) AS roles
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
    WHERE u.org_id = ${orgId}
    GROUP BY u.id
    ORDER BY u.created_at DESC
  `) as UserRow[]
  const users = rows.map(withRoles)
  return opts.full ? users : users.map((u) => ({ ...u, created_at: null, last_login: null }))
}

export async function loadUser(sql: Sql, id: string): Promise<OrgUser | null> {
  const rows = (await sql`
    SELECT u.id, u.email, u.name, u.avatar_url, u.is_active, u.created_at, u.last_login,
           array_agg(DISTINCT jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug)) AS roles
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
    WHERE u.id = ${id}
    GROUP BY u.id
  `) as UserRow[]
  return rows[0] ? withRoles(rows[0]) : null
}

/** Keep org_members.role equal to the user's most senior role (shared/access rank). */
export async function syncMembershipRole(sql: Sql, userId: string): Promise<void> {
  const rows = (await sql`
    SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ${userId}
  `) as Array<{ slug: string }>
  if (rows.length === 0) return
  const slugs = rows.map((r) => r.slug)
  const slug = primaryRole(slugs)?.slug ?? slugs[0]
  await sql`UPDATE org_members SET role = ${slug} WHERE user_id = ${userId} AND role IS DISTINCT FROM ${slug}`
}

interface Actor {
  principal: Principal
  ip: string | null
}

export async function createUser(
  sql: Sql,
  a: Actor,
  input: { email: string; name?: string; password?: string; roleId?: string },
): Promise<OrgUser | null> {
  const p = a.principal
  // The role being handed out must be this org's, and grantable by the caller.
  if (input.roleId) assertGrant(await checkRoleGrant(sql, p, [input.roleId], null))
  if (!input.name || !input.password) throw httpError.badRequest('name_and_password_required')
  const email = input.email.toLowerCase().trim()
  const existing = (await sql`SELECT id FROM users WHERE email = ${email}`) as unknown[]
  if (existing.length > 0) throw httpError.conflict('email_taken')

  const hash = bcrypt.hashSync(input.password, 10)
  const created = (await sql`
    INSERT INTO users (org_id, email, name, password_hash)
    VALUES (${p.org}, ${email}, ${input.name}, ${hash})
    RETURNING id
  `) as Array<{ id: string }>
  const newId = firstRow(created, 'INSERT INTO users').id
  if (input.roleId) {
    await sql`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (${newId}, ${input.roleId}, ${p.sub})`
  }
  await audit({
    orgId: p.org,
    userId: p.sub,
    action: 'user.create',
    resourceType: 'user',
    resourceId: newId,
    details: { email, name: input.name, roleId: input.roleId ?? null },
    ip: a.ip,
  })
  return loadUser(sql, newId)
}

export async function updateUser(
  sql: Sql,
  a: Actor,
  userId: string,
  input: { name?: string; isActive?: boolean; roleIds?: string[] },
): Promise<OrgUser | null> {
  const p = a.principal
  const check = (await sql`SELECT id FROM users WHERE id = ${userId} AND org_id = ${p.org}`) as unknown[]
  if (check.length === 0) throw httpError.notFound('user_not_found')

  // Role changes: tenant-owned roles only, never above the caller's rank or
  // permissions, never on yourself. Deactivation: not yourself, not a superior.
  if (input.roleIds !== undefined) assertGrant(await checkRoleGrant(sql, p, input.roleIds, userId))
  if (input.isActive !== undefined) {
    if (userId === p.sub) throw httpError.forbidden('self_grant')
    assertGrant(await checkTargetRank(sql, p, userId))
  }

  if (input.name !== undefined) await sql`UPDATE users SET name = ${input.name} WHERE id = ${userId}`
  if (input.isActive !== undefined) await sql`UPDATE users SET is_active = ${input.isActive} WHERE id = ${userId}`
  if (input.roleIds !== undefined) {
    await sql`DELETE FROM user_roles WHERE user_id = ${userId}`
    for (const rid of input.roleIds) {
      await sql`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (${userId}, ${rid}, ${p.sub})`
    }
    // One role model: entity memberships mirror the user's most senior role.
    await syncMembershipRole(sql, userId)
    // Role assignments are security-critical — logged separately from user.update.
    await audit({
      orgId: p.org,
      userId: p.sub,
      action: 'user.roles_change',
      resourceType: 'user',
      resourceId: userId,
      details: { roleIds: input.roleIds },
      ip: a.ip,
    })
  }
  if (input.name !== undefined || input.isActive !== undefined) {
    await audit({
      orgId: p.org,
      userId: p.sub,
      action: 'user.update',
      resourceType: 'user',
      resourceId: userId,
      details: { name: input.name, isActive: input.isActive },
      ip: a.ip,
    })
  }
  return loadUser(sql, userId)
}

export async function deactivateUser(sql: Sql, a: Actor, userId: string): Promise<void> {
  const p = a.principal
  if (userId === p.sub) throw httpError.forbidden('self_grant')
  assertGrant(await checkTargetRank(sql, p, userId))
  await sql`UPDATE users SET is_active = false WHERE id = ${userId} AND org_id = ${p.org}`
  await audit({
    orgId: p.org,
    userId: p.sub,
    action: 'user.deactivate',
    resourceType: 'user',
    resourceId: userId,
    details: {},
    ip: a.ip,
  })
}

// ─── Notification preferences (self only) ─────────────────────────────────

export interface UserPreferences {
  email_on_assignment: boolean
  email_on_review_request: boolean
  email_on_anomaly: boolean
  digest_frequency: string
  updated_at: string | null
}

export async function loadPreferences(sql: Sql, userId: string): Promise<UserPreferences> {
  const rows = (await sql`
    SELECT email_on_assignment, email_on_review_request, email_on_anomaly, digest_frequency, updated_at
    FROM user_preferences WHERE user_id = ${userId}
  `) as UserPreferences[]
  return (
    rows[0] ?? {
      email_on_assignment: true,
      email_on_review_request: true,
      email_on_anomaly: true,
      digest_frequency: 'daily',
      updated_at: null,
    }
  )
}

export async function savePreferences(
  sql: Sql,
  userId: string,
  p: Partial<Pick<UserPreferences, 'email_on_assignment' | 'email_on_review_request' | 'email_on_anomaly'>> & {
    digest_frequency?: 'none' | 'daily' | 'weekly'
  },
): Promise<UserPreferences> {
  const rows = (await sql`
    INSERT INTO user_preferences (
      user_id, email_on_assignment, email_on_review_request, email_on_anomaly, digest_frequency, updated_at
    ) VALUES (
      ${userId}, ${p.email_on_assignment ?? true}, ${p.email_on_review_request ?? true},
      ${p.email_on_anomaly ?? true}, ${p.digest_frequency ?? 'daily'}, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      email_on_assignment     = COALESCE(${p.email_on_assignment ?? null}, user_preferences.email_on_assignment),
      email_on_review_request = COALESCE(${p.email_on_review_request ?? null}, user_preferences.email_on_review_request),
      email_on_anomaly        = COALESCE(${p.email_on_anomaly ?? null}, user_preferences.email_on_anomaly),
      digest_frequency        = COALESCE(${p.digest_frequency ?? null}, user_preferences.digest_frequency),
      updated_at = now()
    RETURNING email_on_assignment, email_on_review_request, email_on_anomaly, digest_frequency, updated_at
  `) as UserPreferences[]
  return firstRow(rows, 'upsert user_preferences')
}
