import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'
import { getDb } from './_db.js'
import { cors, requirePermission } from './_auth.js'
import { platformAuditQuery, tenantAuditQuery } from './_operator.js'

/**
 * /api/support-access — the tenant side of Nexus support access (admin.org).
 *
 *   GET                          → requests from Nexus operators for this org
 *   POST ?action=approve&id=     → grant read-only access for the requested minutes
 *   POST ?action=deny&id=        → refuse a pending request
 *   POST ?action=revoke&id=      → end an approved grant early
 *
 * A grant lets that one operator open a read-only configuration snapshot
 * (setup state, entities, members, invitations) — never ESG values or
 * reports. Every read is logged in this org's activity history.
 */
const guid = z.guid()

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  const gate = await requirePermission(req, res, 'admin.org')
  if (!gate) return
  const sql = getDb()
  const orgId = gate.org

  try {
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT g.id, g.operator_email, g.reason, g.duration_minutes, g.status, g.requested_at, g.decided_at, g.expires_at,
               u.name AS decided_by_name
        FROM support_access_grants g LEFT JOIN users u ON u.id = g.decided_by
        WHERE g.org_id = ${orgId}
        ORDER BY g.requested_at DESC LIMIT 50
      ` as Array<Record<string, unknown>>
      return res.status(200).json(rows.map(r => ({
        ...r,
        active: r.status === 'approved' && r.expires_at != null && new Date(r.expires_at as string) > new Date(),
      })))
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

    const action = String(req.query.action ?? '')
    const id = guid.safeParse(req.query.id)
    if (!id.success) return res.status(400).json({ error: 'valid id required' })
    const [g] = await sql`
      SELECT id, status, duration_minutes, operator_user_id, operator_email, expires_at
      FROM support_access_grants WHERE id = ${id.data} AND org_id = ${orgId}
    ` as Array<{ id: string; status: string; duration_minutes: number; operator_user_id: string | null; operator_email: string; expires_at: string | null }>
    if (!g) return res.status(404).json({ error: 'Request not found' })

    const operator = { sub: g.operator_user_id ?? '', email: g.operator_email }
    const log = (what: string, details: Record<string, unknown> = {}) => [
      tenantAuditQuery(sql, { orgId, userId: gate.sub, action: `support.${what}`, resourceType: 'support_access', resourceId: g.id, details: { operator: g.operator_email, ...details }, req }),
      // Operator-side trail records the tenant's decision (actor is the tenant admin).
      platformAuditQuery(sql, { operator, action: `support.${what}_by_tenant`, targetOrgId: orgId, details: { grantId: g.id, by: gate.email, ...details }, req }),
    ]

    if (action === 'approve' || action === 'deny') {
      if (g.status !== 'pending') return res.status(409).json({ error: `Request is ${g.status}`, code: 'not_pending' })
      const next = action === 'approve' ? 'approved' : 'denied'
      await sql.transaction([
        action === 'approve'
          ? sql`UPDATE support_access_grants SET status = 'approved', decided_by = ${gate.sub}, decided_at = now(),
                  expires_at = now() + make_interval(mins => duration_minutes)
                WHERE id = ${g.id} AND status = 'pending'`
          : sql`UPDATE support_access_grants SET status = 'denied', decided_by = ${gate.sub}, decided_at = now()
                WHERE id = ${g.id} AND status = 'pending'`,
        ...log(next === 'approved' ? 'approve' : 'deny', { minutes: g.duration_minutes }),
      ])
    } else if (action === 'revoke') {
      if (g.status !== 'approved') return res.status(409).json({ error: `Request is ${g.status}`, code: 'not_approved' })
      await sql.transaction([
        sql`UPDATE support_access_grants SET status = 'revoked', expires_at = LEAST(expires_at, now()) WHERE id = ${g.id} AND status = 'approved'`,
        ...log('revoke'),
      ])
    } else {
      return res.status(400).json({ error: `Unknown action: ${action}` })
    }
    const [after] = await sql`
      SELECT id, operator_email, reason, duration_minutes, status, requested_at, decided_at, expires_at
      FROM support_access_grants WHERE id = ${g.id}
    ` as Array<Record<string, unknown>>
    return res.status(200).json(after)
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[support-access]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Request failed' })
  }
}
