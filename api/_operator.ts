/**
 * Platform operators (Nexus staff) — the console's guard and audit trail.
 *
 * An operator is a user of the one `kind = 'platform'` organisation who also
 * has a row in `platform_operators`. Their session carries the platform.*
 * permissions and nothing else, and every tenant query in the API filters on
 * the token's org — so an operator session cannot read tenant data. The only
 * way into a tenant is a support grant the tenant admin approved (time-boxed,
 * read-only configuration view, audited on both sides).
 *
 * In production an operator must have TOTP enabled before any console call
 * succeeds (403 `operator_mfa_required`).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { Sql } from './_db.js'
import { getDb } from './_db.js'
import { requirePermission, type TokenWithPerms } from './_auth.js'
import { auditIp } from './_audit.js'

export const PLATFORM_ORG_ID = '00000000-0000-0000-0000-0000000a0000'

export interface OperatorContext extends TokenWithPerms {
  operatorEmail: string
}

export async function requireOperator(req: VercelRequest, res: VercelResponse): Promise<OperatorContext | null> {
  const t = await requirePermission(req, res, 'platform.tenants')
  if (!t) return null
  if (t.org !== PLATFORM_ORG_ID) {
    res.status(403).json({ error: 'Operator accounts live in the platform organisation', code: 'not_operator' })
    return null
  }
  if (process.env.NODE_ENV === 'production') {
    const mfa = await getDb()`SELECT enabled FROM user_mfa WHERE user_id = ${t.sub} LIMIT 1` as Array<{ enabled: boolean }>
    if (!mfa[0]?.enabled) {
      res.status(403).json({ error: 'Turn on two-factor authentication to use the platform console', code: 'operator_mfa_required' })
      return null
    }
  }
  return { ...t, operatorEmail: t.email }
}

/** Build (not run) the operator-audit insert, so it can join a transaction. */
export function platformAuditQuery(sql: Sql, a: {
  operator: { sub: string; email: string }
  action: string
  targetOrgId?: string | null
  details?: Record<string, unknown>
  req?: VercelRequest
}) {
  return sql`
    INSERT INTO platform_audit_log (operator_user_id, operator_email, action, target_org_id, details, ip_address)
    VALUES (${a.operator.sub || null}, ${a.operator.email}, ${a.action}, ${a.targetOrgId ?? null},
            ${JSON.stringify(a.details ?? {})}::jsonb, ${a.req ? auditIp(a.req) : null})
  `
}

/** Tenant-visible audit row for an operator action (shows in the tenant's activity history). */
export function tenantAuditQuery(sql: Sql, a: {
  orgId: string
  userId: string | null
  action: string
  resourceType: string
  resourceId?: string | null
  details?: Record<string, unknown>
  req?: VercelRequest
}) {
  return sql`
    INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
    VALUES (${a.orgId}, ${a.userId}, ${a.action}, ${a.resourceType}, ${a.resourceId ?? null},
            ${JSON.stringify(a.details ?? {})}::jsonb, ${a.req ? auditIp(a.req) : null})
  `
}

/** The approved, unexpired support grant this operator holds on `orgId`, if any. */
export async function activeSupportGrant(sql: Sql, orgId: string, operatorUserId: string): Promise<{ id: string; expires_at: string } | null> {
  const rows = await sql`
    SELECT id, expires_at FROM support_access_grants
    WHERE org_id = ${orgId} AND operator_user_id = ${operatorUserId}
      AND status = 'approved' AND expires_at > now()
    ORDER BY expires_at DESC LIMIT 1
  ` as Array<{ id: string; expires_at: string }>
  return rows[0] ?? null
}
