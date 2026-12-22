/**
 * Audit-log explorer queries (control-plane database: audit_log lives with
 * users, server/platform/audit.ts writes it there). Every filter is optional;
 * `IS NULL OR …` keeps the parameter bound but lets the row through when the
 * filter was not supplied.
 */
import type { Sql } from '../platform/db.js'

export interface AuditFilter {
  from: string | null
  to: string | null
  actorId: string | null
  actions: string[]
  resourceTypes: string[]
}

export interface AuditEntryRow {
  id: string
  user_id: string | null
  user_name: string | null
  user_email: string | null
  action: string
  resource_type: string
  resource_id: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
  created_at: string
}

/** One page of the organisation's audit entries, newest first, with the actor's name and email. */
export async function listAuditEntries(
  sql: Sql,
  orgId: string,
  f: AuditFilter,
  limit: number,
  offset: number,
): Promise<AuditEntryRow[]> {
  return (await sql`
    SELECT al.id, al.user_id, u.name AS user_name, u.email AS user_email, al.action,
           al.resource_type, al.resource_id, al.details, al.ip_address, al.created_at
    FROM audit_log al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE al.org_id = ${orgId}
      AND (${f.from}::timestamptz IS NULL OR al.created_at >= ${f.from}::timestamptz)
      AND (${f.to}::timestamptz IS NULL OR al.created_at <= ${f.to}::timestamptz)
      AND (${f.actorId}::uuid IS NULL OR al.user_id = ${f.actorId}::uuid)
      AND (${f.actions.length === 0} OR al.action = ANY(${f.actions}::text[]))
      AND (${f.resourceTypes.length === 0} OR al.resource_type = ANY(${f.resourceTypes}::text[]))
    ORDER BY al.created_at DESC
    LIMIT ${limit}
    OFFSET ${offset}
  `) as AuditEntryRow[]
}

/** Number of entries matching the filter (paging total). */
export async function countAuditEntries(sql: Sql, orgId: string, f: AuditFilter): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS total
    FROM audit_log al
    WHERE al.org_id = ${orgId}
      AND (${f.from}::timestamptz IS NULL OR al.created_at >= ${f.from}::timestamptz)
      AND (${f.to}::timestamptz IS NULL OR al.created_at <= ${f.to}::timestamptz)
      AND (${f.actorId}::uuid IS NULL OR al.user_id = ${f.actorId}::uuid)
      AND (${f.actions.length === 0} OR al.action = ANY(${f.actions}::text[]))
      AND (${f.resourceTypes.length === 0} OR al.resource_type = ANY(${f.resourceTypes}::text[]))
  `) as Array<{ total: number }>
  return rows[0]?.total ?? 0
}
