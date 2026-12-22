/**
 * Tenant roles (api/roles/*). System roles are defined by shared/access and
 * re-synced on every deploy, so their names and permissions are not
 * tenant-editable; custom roles may carry only permissions the editor holds
 * (server/access/grants.ts checkPermissionIds).
 */
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'
import type { Principal } from '../auth/principal.js'
import { httpError } from '../http/errors.js'
import { audit } from '../platform/audit.js'
import { assertGrant, checkPermissionIds } from '../access/grants.js'
import { canonicalRoleSlug } from '../../shared/access/index.js'

export interface RolePermission {
  id: string
  resource: string
  action: string
  description: string | null
}

export interface RoleView {
  id: string
  name: string
  slug: string
  description: string | null
  is_system: boolean
  created_at: string
  permissions: RolePermission[]
  user_count: string | number
  userCount: number
}

export async function listRoles(sql: Sql, orgId: string): Promise<RoleView[]> {
  const rows = (await sql`
    SELECT r.id, r.name, r.slug, r.description, r.is_system, r.created_at,
           array_agg(DISTINCT jsonb_build_object('id', p.id, 'resource', p.resource, 'action', p.action, 'description', p.description))
             FILTER (WHERE p.id IS NOT NULL) AS permissions,
           (SELECT count(*) FROM user_roles ur WHERE ur.role_id = r.id) AS user_count
    FROM roles r
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE r.org_id = ${orgId}
    GROUP BY r.id
    ORDER BY r.is_system DESC, r.created_at ASC
  `) as Array<Omit<RoleView, 'permissions' | 'userCount'> & { permissions: RolePermission[] | null }>
  return rows.map((r) => ({ ...r, permissions: r.permissions ?? [], userCount: Number(r.user_count) }))
}

export async function createRole(
  sql: Sql,
  p: Principal,
  input: { name: string; slug: string; description?: string; permissionIds?: string[] },
): Promise<{ id: string; name: string; slug: string; description: string | undefined }> {
  // System slugs (and their legacy aliases) are reserved for the catalogue.
  if (canonicalRoleSlug(input.slug)) throw httpError.conflict('reserved_slug', { params: { slug: input.slug } })
  assertGrant(await checkPermissionIds(sql, p, input.permissionIds))
  const created = (await sql`
    INSERT INTO roles (org_id, name, slug, description)
    VALUES (${p.org}, ${input.name}, ${input.slug}, ${input.description || ''})
    RETURNING id
  `) as Array<{ id: string }>
  const roleId = firstRow(created, 'INSERT INTO roles').id
  for (const pid of input.permissionIds ?? []) {
    await sql`INSERT INTO role_permissions (role_id, permission_id) VALUES (${roleId}, ${pid}) ON CONFLICT DO NOTHING`
  }
  return { id: roleId, name: input.name, slug: input.slug, description: input.description }
}

async function ownRole(sql: Sql, orgId: string, roleId: string): Promise<{ is_system: boolean }> {
  const rows = (await sql`SELECT is_system FROM roles WHERE id = ${roleId} AND org_id = ${orgId}`) as Array<{
    is_system: boolean
  }>
  const role = rows[0]
  if (!role) throw httpError.notFound('role_not_found')
  return role
}

export async function updateRole(
  sql: Sql,
  a: { principal: Principal; ip: string },
  roleId: string,
  input: { name?: string; description?: string; permissionIds?: string[] },
): Promise<{ ok: true }> {
  const p = a.principal
  const role = await ownRole(sql, p.org, roleId)
  if (role.is_system && (input.permissionIds !== undefined || input.name)) throw httpError.forbidden('system_role')
  assertGrant(await checkPermissionIds(sql, p, input.permissionIds))

  if (input.name) await sql`UPDATE roles SET name = ${input.name} WHERE id = ${roleId}`
  if (input.description !== undefined)
    await sql`UPDATE roles SET description = ${input.description} WHERE id = ${roleId}`
  if (input.permissionIds !== undefined) {
    await sql`DELETE FROM role_permissions WHERE role_id = ${roleId}`
    for (const pid of input.permissionIds) {
      await sql`INSERT INTO role_permissions (role_id, permission_id) VALUES (${roleId}, ${pid}) ON CONFLICT DO NOTHING`
    }
  }
  await audit({
    orgId: p.org,
    userId: p.sub,
    action: 'role.update',
    resourceType: 'role',
    resourceId: roleId,
    details: { name: input.name, description: input.description, permissionIds: input.permissionIds ?? null },
    ip: a.ip,
  })
  return { ok: true }
}

export async function deleteRole(sql: Sql, p: Principal, roleId: string): Promise<{ ok: true }> {
  const role = await ownRole(sql, p.org, roleId)
  if (role.is_system) throw httpError.forbidden('system_role')
  await sql`DELETE FROM roles WHERE id = ${roleId} AND org_id = ${p.org}`
  return { ok: true }
}
