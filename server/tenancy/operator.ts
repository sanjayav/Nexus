/**
 * Platform operators (Nexus staff) — the console's audit trail.
 *
 * An operator is a user of the one `kind = 'platform'` organisation who also
 * has a row in `platform_operators`. Their session carries the platform.*
 * permissions and nothing else, and every tenant query in the API filters on
 * the token's org — so an operator session cannot read tenant data. The only
 * way into a tenant is a support grant the tenant admin approved (time-boxed,
 * read-only configuration view, audited on both sides).
 *
 * The guard itself is the HTTP kernel's `auth: 'operator'` (server/http/route.ts):
 * platform.tenants, the platform organisation and, in production, TOTP
 * (403 `operator_mfa_required`).
 */
import type { VercelRequest } from '@vercel/node'
import type { Sql } from '../platform/db.js'
import { auditIp } from '../platform/audit.js'

/** The platform organisation; the same id as server/http/route.ts PLATFORM_ORG_ID (seeds import it from here). */
export const PLATFORM_ORG_ID = '00000000-0000-0000-0000-0000000a0000'

/** Client IP for an audit row: the kernel's `ctx.ip` when given, else read from a legacy request. */
const ipOf = (a: { ip?: string | null; req?: VercelRequest }): string | null =>
  a.ip !== undefined ? a.ip || null : a.req ? auditIp(a.req) : null

/** Build (not run) the operator-audit insert, so it can join a transaction. */
export function platformAuditQuery(
  sql: Sql,
  a: {
    operator: { sub: string; email: string }
    action: string
    targetOrgId?: string | null
    details?: Record<string, unknown>
    /** Kernel routes: ctx.ip. */
    ip?: string | null
    req?: VercelRequest
  },
) {
  return sql`
    INSERT INTO platform_audit_log (operator_user_id, operator_email, action, target_org_id, details, ip_address)
    VALUES (${a.operator.sub || null}, ${a.operator.email}, ${a.action}, ${a.targetOrgId ?? null},
            ${JSON.stringify(a.details ?? {})}::jsonb, ${ipOf(a)})
  `
}

/** Tenant-visible audit row for an operator action (shows in the tenant's activity history). */
export function tenantAuditQuery(
  sql: Sql,
  a: {
    orgId: string
    userId: string | null
    action: string
    resourceType: string
    resourceId?: string | null
    details?: Record<string, unknown>
    /** Kernel routes: ctx.ip. */
    ip?: string | null
    req?: VercelRequest
  },
) {
  return sql`
    INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
    VALUES (${a.orgId}, ${a.userId}, ${a.action}, ${a.resourceType}, ${a.resourceId ?? null},
            ${JSON.stringify(a.details ?? {})}::jsonb, ${ipOf(a)})
  `
}

/** The approved, unexpired support grant this operator holds on `orgId`, if any. */
export async function activeSupportGrant(
  sql: Sql,
  orgId: string,
  operatorUserId: string,
): Promise<{ id: string; expires_at: string } | null> {
  const rows = (await sql`
    SELECT id, expires_at FROM support_access_grants
    WHERE org_id = ${orgId} AND operator_user_id = ${operatorUserId}
      AND status = 'approved' AND expires_at > now()
    ORDER BY expires_at DESC LIMIT 1
  `) as Array<{ id: string; expires_at: string }>
  return rows.at(0) ?? null
}
