/**
 * The organisation's request for the full platform (/api/billing POST).
 * Saving the request is what counts; the sales alert and the requester's
 * confirmation are best-effort (server/tenancy/fullPlatform.ts).
 */
import * as crypto from 'node:crypto'
import type { VercelRequest } from '@vercel/node'
import type { Sql } from '../platform/db.js'
import { AppError, httpError } from '../http/errors.js'
import { tenantAuditQuery } from '../tenancy/operator.js'
import { loadSubscription, type OrgSubscription } from '../tenancy/subscription.js'
import { announceFullPlatformRequest, openRequestOf } from '../tenancy/fullPlatform.js'
import type {
  FullPlatformRequestBody,
  FullPlatformRequestedDto,
  SubscriptionDto,
} from '../../shared/contracts/billing.js'

const requestOpen = () => new AppError(409, 'request_open', { messageKey: 'billing.request_open' })

function isOpenRequestConflict(e: unknown): boolean {
  if (typeof e !== 'object' || e === null) return false
  if ((e as { constraint?: unknown }).constraint === 'uq_upgrade_requests_open') return true
  return e instanceof Error && e.message.includes('uq_upgrade_requests_open')
}

/** The session's subscription shape plus the trial start (for "day N of 90"). */
export function publicSubscription(s: OrgSubscription): SubscriptionDto {
  return {
    plan: s.plan,
    state: s.state,
    trialEndsAt: s.trialEndsAt,
    daysLeft: s.daysLeft,
    upgradeRequested: s.upgradeRequested,
    trialStartedAt: s.trialStartedAt,
    signupSource: s.signupSource,
  }
}

/** 409 already_full / request_open; 404 when the organisation is gone. */
export async function requestFullPlatform(
  sql: Sql,
  a: { orgId: string; userId: string; input: FullPlatformRequestBody; req: VercelRequest },
): Promise<FullPlatformRequestedDto> {
  const subscription = await loadSubscription(sql, a.orgId)
  if (!subscription) throw httpError.notFound()
  // The shared public demo is nobody's organisation: visitors start their own trial instead.
  if (subscription.publicDemo) throw httpError.forbidden('demo_read_only')
  if (subscription.state === 'active') throw new AppError(409, 'already_full', { messageKey: 'billing.already_full' })
  if (subscription.upgradeRequested) throw requestOpen()

  const me = (
    (await sql`SELECT id, name, email FROM users WHERE id = ${a.userId}`) as Array<{
      id: string
      name: string
      email: string
    }>
  ).at(0)
  if (!me) throw httpError.unauthorized()
  const id = crypto.randomUUID()
  const request = {
    seats: a.input.seats ?? null,
    message: a.input.message || null,
    contactPhone: a.input.contactPhone || null,
  }
  try {
    await sql.transaction([
      sql`INSERT INTO upgrade_requests (id, org_id, requested_by, seats, message, contact_phone)
          VALUES (${id}, ${a.orgId}, ${a.userId}, ${request.seats}, ${request.message}, ${request.contactPhone})`,
      tenantAuditQuery(sql, {
        orgId: a.orgId,
        userId: a.userId,
        action: 'full_platform.requested',
        resourceType: 'upgrade_request',
        resourceId: id,
        details: {
          seats: request.seats,
          contactPhone: request.contactPhone,
          hasMessage: Boolean(request.message),
          trialState: subscription.state,
        },
        req: a.req,
      }),
    ])
  } catch (e) {
    // Two admins clicking at once: the partial unique index keeps one open request.
    if (isOpenRequestConflict(e)) throw requestOpen()
    throw e
  }

  const delivery = await announceFullPlatformRequest(sql, { orgId: a.orgId, request, requester: me })
  const [open, next] = await Promise.all([openRequestOf(sql, a.orgId), loadSubscription(sql, a.orgId)])
  return { request: open, subscription: next ? publicSubscription(next) : null, ...delivery }
}
