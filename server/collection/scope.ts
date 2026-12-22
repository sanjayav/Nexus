/**
 * Entity scope for the collection workflow (M5), on top of the tenant-wide
 * entity scope in server/access/scope.ts (one scope rule for invitations, homes and
 * the workflow).
 *
 * A user sees and decides on an assignment when ANY of these hold:
 *   · their role has org-wide data scope (shared/access `dataScope: 'org'`);
 *   · the assignment's entity is inside the subtree of one of their
 *     org_members entities (a subsidiary reviewer sees its bases, not a
 *     sibling subsidiary's);
 *   · they are the assignee, the named reviewer or the named approver.
 */
import type { Sql } from '../platform/db.js'
import { loadEntityScope } from '../access/scope.js'

export interface CollectionScope {
  orgWide: boolean
  /** Entities in the user's subtrees (empty when orgWide). */
  entityIds: Set<string>
}

export async function resolveScope(
  sql: Sql,
  orgId: string,
  user: { id: string; email: string },
  roleSlugs: Iterable<string>,
): Promise<CollectionScope> {
  const s = await loadEntityScope(sql, user.id, orgId, roleSlugs)
  return { orgWide: s.orgWide, entityIds: new Set(s.entityIds) }
}

export function entityInScope(scope: CollectionScope, entityId: string | null): boolean {
  if (scope.orgWide) return true
  return !!entityId && scope.entityIds.has(entityId)
}
