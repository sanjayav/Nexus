/**
 * Role catalogue → database. The shared/access catalogue is the source of
 * truth; these helpers make the `permissions`, `roles` and `role_permissions`
 * tables match it. Idempotent; safe to run on every deploy (reference seed)
 * and when an organisation is created (register / demo seeds).
 */
import type { Sql } from '../platform/db.js'
import { PERMISSION_DEFS, SYSTEM_ROLES, TENANT_ROLE_SLUGS, type SystemRoleSlug } from '../../shared/access/index.js'

/** Upsert every tenant-scoped permission; remove platform-scoped rows if present. */
export async function syncPermissions(sql: Sql): Promise<void> {
  const tenant = PERMISSION_DEFS.filter((d) => d.scope === 'tenant')
  await sql`
    INSERT INTO permissions (resource, action, description)
    SELECT x.resource, x.action, x.description
    FROM unnest(${tenant.map((d) => d.resource)}::text[], ${tenant.map((d) => d.action)}::text[], ${tenant.map((d) => d.description)}::text[])
      AS x(resource, action, description)
    ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description
  `
  const platform = PERMISSION_DEFS.filter((d) => d.scope === 'platform')
  // Platform permissions must never be attachable to a tenant role.
  await sql`
    DELETE FROM permissions
    WHERE (resource || '.' || action) = ANY(${platform.map((d) => d.key)}::text[])
  `
}

/**
 * Create / refresh the system roles of one organisation and their permission
 * links. Custom (non-system) roles are left alone.
 */
export async function ensureSystemRoles(sql: Sql, orgId: string): Promise<Record<SystemRoleSlug, string>> {
  const slugs = TENANT_ROLE_SLUGS
  await sql`
    INSERT INTO roles (org_id, name, slug, description, is_system)
    SELECT ${orgId}::uuid, x.name, x.slug, x.description, true
    FROM unnest(${slugs.map((s) => SYSTEM_ROLES[s].name)}::text[], ${slugs as string[]}::text[], ${slugs.map((s) => SYSTEM_ROLES[s].description)}::text[])
      AS x(name, slug, description)
    ON CONFLICT (org_id, slug) DO UPDATE
      SET name = EXCLUDED.name, description = EXCLUDED.description, is_system = true
  `
  const pairSlugs: string[] = []
  const pairKeys: string[] = []
  for (const s of slugs)
    for (const p of SYSTEM_ROLES[s].permissions) {
      pairSlugs.push(s)
      pairKeys.push(p)
    }

  // Drop links that the catalogue no longer grants…
  await sql`
    DELETE FROM role_permissions rp
    USING roles r, permissions p
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
      AND r.org_id = ${orgId}::uuid AND r.slug = ANY(${slugs as string[]}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM unnest(${pairSlugs}::text[], ${pairKeys}::text[]) AS x(slug, key)
        WHERE x.slug = r.slug AND x.key = p.resource || '.' || p.action
      )
  `
  // …and add the ones it does.
  await sql`
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id
    FROM unnest(${pairSlugs}::text[], ${pairKeys}::text[]) AS x(slug, key)
    JOIN roles r ON r.org_id = ${orgId}::uuid AND r.slug = x.slug
    JOIN permissions p ON p.resource || '.' || p.action = x.key
    ON CONFLICT DO NOTHING
  `
  const rows = (await sql`
    SELECT id, slug FROM roles WHERE org_id = ${orgId}::uuid AND slug = ANY(${slugs as string[]}::text[])
  `) as Array<{ id: string; slug: SystemRoleSlug }>
  return Object.fromEntries(rows.map((r) => [r.slug, r.id])) as Record<SystemRoleSlug, string>
}

/**
 * The system roles of a NEW organisation as two pre-built queries, so tenant
 * provisioning can create the org, its roles and the first-admin invitation
 * in one transaction. (ensureSystemRoles is the idempotent repair path.)
 */
export function systemRoleQueries(sql: Sql, orgId: string) {
  const slugs = TENANT_ROLE_SLUGS
  const pairSlugs: string[] = []
  const pairKeys: string[] = []
  for (const s of slugs)
    for (const p of SYSTEM_ROLES[s].permissions) {
      pairSlugs.push(s)
      pairKeys.push(p)
    }
  return [
    sql`
      INSERT INTO roles (org_id, name, slug, description, is_system)
      SELECT ${orgId}::uuid, x.name, x.slug, x.description, true
      FROM unnest(${slugs.map((s) => SYSTEM_ROLES[s].name)}::text[], ${slugs as string[]}::text[], ${slugs.map((s) => SYSTEM_ROLES[s].description)}::text[])
        AS x(name, slug, description)
      ON CONFLICT (org_id, slug) DO NOTHING
    `,
    sql`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM unnest(${pairSlugs}::text[], ${pairKeys}::text[]) AS x(slug, key)
      JOIN roles r ON r.org_id = ${orgId}::uuid AND r.slug = x.slug
      JOIN permissions p ON p.resource || '.' || p.action = x.key
      ON CONFLICT DO NOTHING
    `,
  ]
}

/** Reference-seed entry point: permissions + system roles for every tenant organisation. */
export async function syncAccessCatalogue(sql: Sql): Promise<{ orgs: number }> {
  await syncPermissions(sql)
  // The platform organisation (Nexus staff) holds no tenant roles.
  const orgs =
    (await sql`SELECT id FROM organisations WHERE kind IS DISTINCT FROM 'platform' ORDER BY created_at`) as Array<{
      id: string
    }>
  for (const o of orgs) await ensureSystemRoles(sql, o.id)
  return { orgs: orgs.length }
}

/** Replace a user's roles with exactly `roleSlug` in their org (seeds / invites). */
export async function setUserRole(
  sql: Sql,
  userId: string,
  orgId: string,
  roleSlug: string,
  assignedBy: string | null = null,
): Promise<void> {
  await sql`DELETE FROM user_roles WHERE user_id = ${userId}`
  await sql`
    INSERT INTO user_roles (user_id, role_id, assigned_by)
    SELECT ${userId}::uuid, r.id, ${assignedBy}::uuid FROM roles r
    WHERE r.org_id = ${orgId}::uuid AND r.slug = ${roleSlug}
    ON CONFLICT DO NOTHING
  `
}
