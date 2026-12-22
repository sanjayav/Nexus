/**
 * Entity scope — where in the organisation tree a user may act.
 *
 * Roles with `dataScope: 'org'` (shared/access) see the whole tenant. Every
 * other role is limited to the entities of the user's org_members rows and
 * their descendants (集团 → 二级单位 → 基地). Invitations carry the scope; the
 * accept step writes the membership.
 */
import type { Sql } from '../platform/db.js'
import { hasOrgWideScope } from '../../shared/access/index.js'

export interface EntityScope {
  orgWide: boolean
  /** Membership anchors (the entities the user was scoped to). */
  anchors: Array<{ id: string; name: string; type: string }>
  /** Anchors plus every descendant. Empty when orgWide. */
  entityIds: string[]
}

export async function loadEntityScope(
  sql: Sql,
  userId: string,
  orgId: string,
  roleSlugs: Iterable<string>,
): Promise<EntityScope> {
  const anchors = (await sql`
    SELECT DISTINCT e.id, e.name, e.type
    FROM org_members m JOIN org_entities e ON e.id = m.entity_id AND e.org_id = m.org_id
    WHERE m.org_id = ${orgId} AND m.user_id = ${userId}
    ORDER BY e.name
  `) as Array<{ id: string; name: string; type: string }>
  if (hasOrgWideScope(roleSlugs)) return { orgWide: true, anchors, entityIds: [] }
  if (anchors.length === 0) return { orgWide: false, anchors, entityIds: [] }
  const rows = (await sql`
    WITH RECURSIVE sub AS (
      SELECT id FROM org_entities WHERE org_id = ${orgId} AND id = ANY(${anchors.map((a) => a.id)}::uuid[])
      UNION
      SELECT e.id FROM org_entities e JOIN sub ON e.parent_id = sub.id WHERE e.org_id = ${orgId}
    )
    SELECT id FROM sub
  `) as Array<{ id: string }>
  return { orgWide: false, anchors, entityIds: rows.map((r) => r.id) }
}
