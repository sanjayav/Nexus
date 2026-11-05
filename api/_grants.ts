/**
 * Server-side role-grant checks (shared/access `canGrantRole`), used by
 * /api/users (create / invite / role change / deactivate) and /api/roles.
 *
 * A grant is refused unless every role:
 *   • belongs to the caller's organisation (foreign / unknown id → 404),
 *   • is not platform-scoped,
 *   • has rank ≤ the caller's highest rank, and
 *   • carries only permissions the caller holds (no escalation),
 * and the caller is not changing their own roles. Changing another user is
 * also refused when that user outranks the caller.
 */
import type { Sql } from './_db.js'
import type { TokenWithPerms } from './_auth.js'
import { canGrantRole, highestRank } from '../shared/access/index.js'

export type GrantResult = { ok: true } | { ok: false; status: 403 | 404; error: string; code: string }

export async function checkRoleGrant(
  sql: Sql,
  granter: TokenWithPerms,
  roleIds: string[],
  targetUserId: string | null,
): Promise<GrantResult> {
  const self = targetUserId !== null && targetUserId === granter.sub
  if (self) return { ok: false, status: 403, error: 'You cannot change your own roles', code: 'self_grant' }

  if (targetUserId) {
    const outranks = await checkTargetRank(sql, granter, targetUserId)
    if (!outranks.ok) return outranks
  }
  if (roleIds.length === 0) return { ok: true }

  const rows = await sql`
    SELECT r.id, r.slug,
           COALESCE(array_agg(p.resource || '.' || p.action) FILTER (WHERE p.id IS NOT NULL), '{}') AS perms
    FROM roles r
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE r.id = ANY(${roleIds}::uuid[]) AND r.org_id = ${granter.org}
    GROUP BY r.id
  ` as Array<{ id: string; slug: string; perms: string[] }>
  if (rows.length !== new Set(roleIds).size) {
    return { ok: false, status: 404, error: 'Role not found in this organisation', code: 'role_not_found' }
  }
  for (const r of rows) {
    const d = canGrantRole({
      granterPermissions: granter.permissions,
      granterRoleSlugs: granter.roleSlugs,
      roleSlug: r.slug,
      rolePermissions: r.perms,
      self: false,
    })
    if (!d.ok) {
      return { ok: false, status: 403, error: `Cannot grant role '${r.slug}': ${d.code}${d.detail ? ` (${d.detail})` : ''}`, code: d.code }
    }
  }
  return { ok: true }
}

/** The target must be in the caller's org and must not outrank the caller. */
export async function checkTargetRank(sql: Sql, granter: TokenWithPerms, targetUserId: string): Promise<GrantResult> {
  const rows = await sql`
    SELECT u.id, COALESCE(array_agg(r.slug) FILTER (WHERE r.id IS NOT NULL), '{}') AS slugs
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
    WHERE u.id = ${targetUserId} AND u.org_id = ${granter.org}
    GROUP BY u.id
  ` as Array<{ id: string; slugs: string[] }>
  if (rows.length === 0) return { ok: false, status: 404, error: 'User not found', code: 'user_not_found' }
  if (highestRank(rows[0].slugs) > highestRank(granter.roleSlugs)) {
    return { ok: false, status: 403, error: 'That user outranks you', code: 'rank_exceeded' }
  }
  return { ok: true }
}

/** Permission ids for a custom role: must exist (tenant catalogue) and be held by the caller. */
export async function checkPermissionIds(sql: Sql, granter: TokenWithPerms, permissionIds: unknown): Promise<GrantResult> {
  if (!Array.isArray(permissionIds)) return { ok: true }
  const ids = permissionIds.filter((x): x is string => typeof x === 'string')
  if (ids.length !== permissionIds.length) return { ok: false, status: 404, error: 'Unknown permission', code: 'permission_not_found' }
  if (ids.length === 0) return { ok: true }
  const rows = await sql`
    SELECT id, resource || '.' || action AS key FROM permissions WHERE id = ANY(${ids}::uuid[])
  ` as Array<{ id: string; key: string }>
  if (rows.length !== new Set(ids).size) return { ok: false, status: 404, error: 'Unknown permission', code: 'permission_not_found' }
  const missing = rows.filter(r => !granter.permissions.has(r.key)).map(r => r.key)
  if (missing.length > 0) {
    return { ok: false, status: 403, error: `Cannot grant permissions you do not hold: ${missing.join(', ')}`, code: 'permission_escalation' }
  }
  return { ok: true }
}
