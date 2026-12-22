import { z } from 'zod'
import type { Sql } from '../../server/platform/db.js'
import { route } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import { q, query } from '../../server/http/validate.js'
import { platformAuditQuery, tenantAuditQuery } from '../../server/tenancy/operator.js'
import { announceFullPlatformActive } from '../../server/tenancy/fullPlatform.js'
import { listUpgradeRequests, updateUpgradeRequest } from '../../server/tenancy/repo.js'
import { PAID_PLANS, UPGRADE_STATUSES, subscriptionOf, type SubscriptionState } from '../../shared/subscription.js'

/**
 * /api/platform/upgrade-requests — requests for the full platform, for Nexus
 * staff (platform.tenants, operator TOTP in production).
 *
 *   GET   [?status=open|contacted|converted|declined]  → requests, open first, with org and trial facts
 *   PATCH { id, status, notes?, convertTo?, seats? }
 *         status 'converted' needs convertTo ('standard' | 'enterprise', an internal tier):
 *         the org's plan is set, its seat limit becomes `seats` (none = unlimited), the trial
 *         end is cleared (read-only lifts at once), both sides are audited, and the requester
 *         is emailed that the full platform is active.
 *         409 `request_closed` once a request is converted or declined (also when a
 *         concurrent close wins the race); 404 `upgrade_request_not_found`.
 */
const patchSchema = z
  .object({
    id: z.guid(),
    status: z.enum(UPGRADE_STATUSES),
    notes: z.string().trim().max(4000).optional().nullable(),
    convertTo: z.enum(PAID_PLANS).optional(),
    seats: z.number().int().min(1).max(100_000).optional().nullable(),
  })
  .refine((b) => (b.status === 'converted') === Boolean(b.convertTo), {
    message: 'convertTo is required exactly when status is converted',
    path: ['convertTo'],
  })

export interface UpgradeRequestRow {
  id: string
  orgId: string
  orgName: string
  orgNameZh: string | null
  orgSlug: string
  orgStatus: string
  market: 'cn' | 'global'
  plan: string
  seatLimit: number | null
  signupSource: 'operator' | 'self_serve'
  trialStartedAt: string | null
  trialEndsAt: string | null
  subscriptionState: SubscriptionState
  daysLeft: number | null
  requestedBy: { id: string; name: string; email: string } | null
  seats: number | null
  message: string | null
  contactPhone: string | null
  status: (typeof UPGRADE_STATUSES)[number]
  notes: string | null
  handledBy: { id: string; email: string } | null
  handledAt: string | null
  createdAt: string
}

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null)

async function listRequests(sql: Sql, f: { id?: string | null; status?: string | null }): Promise<UpgradeRequestRow[]> {
  const rows = await listUpgradeRequests(sql, f)
  const now = new Date()
  return rows.map((r): UpgradeRequestRow => {
    const sub = subscriptionOf({ plan: r.plan, trialEndsAt: r.trial_ends_at }, now)
    return {
      id: r.id,
      orgId: r.org_id,
      orgName: r.org_name,
      orgNameZh: r.org_name_zh,
      orgSlug: r.org_slug,
      orgStatus: r.org_status,
      market: r.market === 'cn' ? 'cn' : 'global',
      plan: r.plan,
      seatLimit: r.seat_limit,
      signupSource: r.signup_source === 'self_serve' ? 'self_serve' : 'operator',
      trialStartedAt: iso(r.trial_started_at),
      trialEndsAt: sub.trialEndsAt,
      subscriptionState: sub.state,
      daysLeft: sub.daysLeft,
      requestedBy: r.req_id ? { id: r.req_id, name: String(r.req_name), email: String(r.req_email) } : null,
      seats: r.seats,
      message: r.message,
      contactPhone: r.contact_phone,
      status: r.status as UpgradeRequestRow['status'],
      notes: r.notes,
      handledBy: r.op_id ? { id: r.op_id, email: String(r.op_email) } : null,
      handledAt: iso(r.handled_at),
      createdAt: iso(r.created_at)!,
    }
  })
}

/** The `nexus_guard(false, 'request_closed')` raised inside the transaction when another operator closed the request first. */
function isClosedGuard(e: unknown): boolean {
  return /nexus_guard:request_closed/.test(e instanceof Error ? e.message : String(e))
}

export default route({ auth: 'operator' })
  .get({
    query: query({ status: q.enum(UPGRADE_STATUSES).optional() }),
    handler: (ctx) => listRequests(ctx.db, { status: ctx.query.status ?? null }),
  })
  .patch({
    body: patchSchema,
    handler: async (ctx) => {
      const sql = ctx.db
      const b = ctx.body
      const current = (await listRequests(sql, { id: b.id }))[0]
      if (!current) throw httpError.notFound('upgrade_request_not_found')
      if (current.status === 'converted' || current.status === 'declined') {
        throw httpError.conflict('request_closed', { details: { status: current.status } })
      }
      const opRef = { sub: ctx.principal.sub, email: ctx.operatorEmail }
      const notes = b.notes === undefined ? current.notes : b.notes || null
      const convert = b.status === 'converted' && b.convertTo ? { plan: b.convertTo, seats: b.seats ?? null } : null
      const details = {
        requestId: b.id,
        from: current.status,
        to: b.status,
        notes,
        ...(convert
          ? {
              plan: convert.plan,
              seatLimit: convert.seats,
              previousPlan: current.plan,
              previousTrialEnd: current.trialEndsAt,
            }
          : {}),
      }

      try {
        // Only an open request moves (a concurrent close raises request_closed).
        await updateUpgradeRequest(
          sql,
          {
            id: b.id,
            status: b.status,
            notes,
            handledBy: ctx.principal.sub,
            convert: convert ? { orgId: current.orgId, plan: convert.plan, seats: convert.seats } : null,
          },
          [
            platformAuditQuery(sql, {
              operator: opRef,
              action: convert ? 'tenant.convert_full_platform' : 'full_platform.request_status',
              targetOrgId: current.orgId,
              details,
              req: ctx.req,
            }),
            tenantAuditQuery(sql, {
              orgId: current.orgId,
              userId: ctx.principal.sub,
              action: convert ? 'tenant.full_platform_activated' : 'full_platform.request_status',
              resourceType: 'upgrade_request',
              resourceId: b.id,
              details: { ...details, notes: undefined, operator: ctx.operatorEmail },
              req: ctx.req,
            }),
          ],
        )
      } catch (e) {
        if (isClosedGuard(e)) throw new AppError(409, 'request_closed', { cause: e })
        throw e
      }

      const delivery = convert
        ? await announceFullPlatformActive(sql, current.orgId, current.requestedBy?.id ?? null)
        : null
      const updated = (await listRequests(sql, { id: b.id }))[0]
      return { ...updated, ...(delivery ? { clientEmailed: delivery.emailed } : {}) }
    },
  })
