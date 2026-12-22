import { z } from 'zod'
import { route } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { q } from '../server/http/validate.js'
import { platformAuditQuery, tenantAuditQuery } from '../server/tenancy/operator.js'
import {
  decideSupportGrant,
  findSupportGrant,
  listSupportGrants,
  loadSupportGrant,
  revokeSupportGrant,
} from '../server/tenancy/repo.js'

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
export default route({ auth: 'session', permission: 'admin.org' })
  .get({
    handler: async (ctx) => {
      const rows = await listSupportGrants(ctx.db, ctx.orgId)
      return rows.map((r) => ({
        ...r,
        active: r.status === 'approved' && r.expires_at != null && new Date(r.expires_at) > new Date(),
      }))
    },
  })
  .post({
    query: z.object({ action: q.enum(['approve', 'deny', 'revoke']), id: q.uuid() }),
    handler: async (ctx) => {
      const sql = ctx.db
      const orgId = ctx.orgId
      const gate = ctx.principal
      const { action, id } = ctx.query
      const g = await findSupportGrant(sql, orgId, id)
      if (!g) throw httpError.notFound('support_request_not_found')

      const operator = { sub: g.operator_user_id ?? '', email: g.operator_email }
      const log = (what: string, details: Record<string, unknown> = {}) => [
        tenantAuditQuery(sql, {
          orgId,
          userId: gate.sub,
          action: `support.${what}`,
          resourceType: 'support_access',
          resourceId: g.id,
          details: { operator: g.operator_email, ...details },
          req: ctx.req,
        }),
        // Operator-side trail records the tenant's decision (actor is the tenant admin).
        platformAuditQuery(sql, {
          operator,
          action: `support.${what}_by_tenant`,
          targetOrgId: orgId,
          details: { grantId: g.id, by: gate.email, ...details },
          req: ctx.req,
        }),
      ]

      if (action === 'approve' || action === 'deny') {
        if (g.status !== 'pending') throw httpError.conflict('not_pending', { details: { status: g.status } })
        await decideSupportGrant(sql, g.id, action, gate.sub, log(action, { minutes: g.duration_minutes }))
      } else {
        if (g.status !== 'approved') throw httpError.conflict('not_approved', { details: { status: g.status } })
        await revokeSupportGrant(sql, g.id, log('revoke'))
      }
      const after = await loadSupportGrant(sql, g.id)
      return after
    },
  })
