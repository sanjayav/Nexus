/**
 * Requests for the full platform — shared by the tenant side (api/billing.ts),
 * the operator console (api/platform/upgrade-requests.ts) and the daily trial
 * job (server/tenancy/trialNotices.ts).
 *
 * Client-facing wording is "the full platform"; plan tiers are an internal
 * operator field and never appear in client copy (README §7.9).
 */
import type { Sql } from '../platform/db.js'
import { notify } from '../notify/notify.js'
import { resolveRecipientLocale } from './orgSettings.js'
import {
  WORKSPACE_ACCESS_ROUTE,
  addressList,
  appBaseUrl,
  renderFullPlatformActiveEmail,
  renderRequestReceivedEmail,
  renderSalesAlertEmail,
  sendEmail,
} from '../notify/email.js'
import { subscriptionOf, type PAID_PLANS } from '../../shared/subscription.js'
import { AppError } from '../http/errors.js'
import { log } from '../http/log.js'
import { platformAuditQuery, tenantAuditQuery } from './operator.js'
import { orgDisplayName } from '../../shared/org/displayName.js'

export interface OrgAdmin {
  id: string
  email: string
  name: string
}

/** Active users of the org who hold admin.org (the people who may request the full platform). */
export async function orgAdmins(sql: Sql, orgId: string): Promise<OrgAdmin[]> {
  return (await sql`
    SELECT DISTINCT u.id, u.email, u.name FROM users u
    JOIN user_roles ur ON ur.user_id = u.id
    JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
    JOIN role_permissions rp ON rp.role_id = r.id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE u.org_id = ${orgId} AND u.is_active = true AND p.resource = 'admin' AND p.action = 'org'
    ORDER BY u.email
  `) as OrgAdmin[]
}

export interface UpgradeRequestView {
  id: string
  status: 'open' | 'contacted' | 'converted' | 'declined'
  seats: number | null
  message: string | null
  contactPhone: string | null
  createdAt: string
  requestedBy: { id: string; name: string; email: string } | null
}

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null)

/** The org's open ('open' | 'contacted') request, as the tenant sees it (no operator notes). */
export async function openRequestOf(sql: Sql, orgId: string): Promise<UpgradeRequestView | null> {
  const rows = (await sql`
    SELECT r.id, r.status, r.seats, r.message, r.contact_phone, r.created_at, u.id AS user_id, u.name AS user_name, u.email AS user_email
    FROM upgrade_requests r LEFT JOIN users u ON u.id = r.requested_by
    WHERE r.org_id = ${orgId} AND r.status IN ('open', 'contacted')
    ORDER BY r.created_at DESC LIMIT 1
  `) as Array<Record<string, unknown>>
  const r = rows.at(0)
  if (!r) return null
  return {
    id: String(r.id),
    status: r.status as UpgradeRequestView['status'],
    seats: r.seats == null ? null : Number(r.seats),
    message: (r.message as string | null) ?? null,
    contactPhone: (r.contact_phone as string | null) ?? null,
    createdAt: iso(r.created_at) ?? new Date().toISOString(),
    requestedBy:
      typeof r.user_id === 'string' ? { id: r.user_id, name: String(r.user_name), email: String(r.user_email) } : null,
  }
}

interface OrgFacts {
  name: string
  name_zh: string | null
  slug: string
  plan: string
  signup_source: string | null
  trial_started_at: string | Date | null
  trial_ends_at: string | Date | null
  market: string | null
}

async function orgFacts(sql: Sql, orgId: string): Promise<OrgFacts | null> {
  const rows = (await sql`
    SELECT o.name, o.name_zh, o.slug, o.plan, o.signup_source, o.trial_started_at, o.trial_ends_at, s.market
    FROM organisations o LEFT JOIN org_settings s ON s.org_id = o.id WHERE o.id = ${orgId}
  `) as OrgFacts[]
  return rows[0] ?? null
}

/** Organisation name as its own people read it. */
const displayName = (o: OrgFacts, locale: string): string => orgDisplayName(o, locale)

/**
 * After a request is saved: alert Aeiforo sales, confirm to the requester,
 * and put an in-app notification in front of every org admin. Email failures
 * never undo the request — the console lists it either way.
 */
export async function announceFullPlatformRequest(
  sql: Sql,
  a: {
    orgId: string
    request: { seats: number | null; message: string | null; contactPhone: string | null }
    requester: { id: string; name: string; email: string }
  },
): Promise<{ salesNotified: boolean; confirmationSent: boolean }> {
  const o = await orgFacts(sql, a.orgId)
  if (!o) return { salesNotified: false, confirmationSent: false }
  const sub = subscriptionOf({ plan: o.plan, trialEndsAt: o.trial_ends_at })
  const base = appBaseUrl()

  let salesNotified = false
  const sales = addressList(process.env.SALES_NOTIFY_EMAIL)
  if (sales.length === 0) {
    if (process.env.NODE_ENV === 'production') {
      log.error(
        'SALES_NOTIFY_EMAIL is not set: full-platform request saved but sales were not emailed (see /console)',
        { orgId: a.orgId },
      )
    }
  } else {
    const mail = renderSalesAlertEmail('en', {
      orgName: o.name_zh && o.name_zh !== o.name ? `${o.name} / ${o.name_zh}` : o.name,
      orgSlug: o.slug,
      market: o.market === 'cn' ? 'cn' : 'global',
      signupSource: o.signup_source === 'self_serve' ? 'self_serve' : 'operator',
      requesterName: a.requester.name,
      requesterEmail: a.requester.email,
      seats: a.request.seats,
      message: a.request.message,
      contactPhone: a.request.contactPhone,
      trialStartedAt: o.trial_started_at ? new Date(o.trial_started_at).toISOString() : null,
      trialEndsAt: sub.trialEndsAt,
      daysLeft: sub.daysLeft,
      expired: sub.state === 'trial_expired',
      consoleUrl: `${base}/console`,
    })
    salesNotified = (await sendEmail({ to: sales, replyTo: a.requester.email, ...mail })).ok
  }

  const locale = await resolveRecipientLocale(sql, { orgId: a.orgId, userId: a.requester.id })
  const confirmation = renderRequestReceivedEmail(locale, {
    name: a.requester.name,
    org: displayName(o, locale),
    trialEndsAt: sub.trialEndsAt,
    expired: sub.state === 'trial_expired',
    url: `${base}${WORKSPACE_ACCESS_ROUTE}`,
  })
  const confirmationSent = (await sendEmail({ to: a.requester.email, ...confirmation })).ok

  for (const admin of await orgAdmins(sql, a.orgId)) {
    await notify(
      {
        orgId: a.orgId,
        userId: admin.id,
        // The requester already has the confirmation email; other admins get one with the in-app row.
        toEmail: admin.id === a.requester.id ? null : admin.email,
        kind: 'full_platform_requested',
        subject: 'Full platform requested',
        message: {
          key: 'notify.full_platform_requested',
          params: { requester: a.requester.name, org: o.name },
          paramsByLocale: { zh: { org: o.name_zh || o.name } },
        },
        route: WORKSPACE_ACCESS_ROUTE,
      },
      { sql },
    ).catch(() => {
      /* in-app row is best-effort */
    })
  }
  return { salesNotified, confirmationSent }
}

/** After the operator converts the org: tell the requester (email) and every admin (in-app). */
export async function announceFullPlatformActive(
  sql: Sql,
  orgId: string,
  requesterId: string | null,
): Promise<{ emailed: boolean }> {
  const o = await orgFacts(sql, orgId)
  if (!o) return { emailed: false }
  const admins = await orgAdmins(sql, orgId)
  let emailed = false
  const recipient =
    (requesterId ? admins.find((x) => x.id === requesterId) : null) ??
    (requesterId
      ? (
          (await sql`SELECT id, email, name FROM users WHERE id = ${requesterId} AND is_active = true`) as OrgAdmin[]
        ).at(0)
      : null) ??
    admins.at(0) ??
    null
  if (recipient) {
    const locale = await resolveRecipientLocale(sql, { orgId, userId: recipient.id })
    const mail = renderFullPlatformActiveEmail(locale, {
      name: recipient.name,
      org: displayName(o, locale),
      url: appBaseUrl(),
    })
    emailed = (await sendEmail({ to: recipient.email, ...mail })).ok
  }
  for (const admin of admins) {
    await notify(
      {
        orgId,
        userId: admin.id,
        toEmail: null,
        kind: 'full_platform_active',
        subject: 'Full platform activated',
        message: {
          key: 'notify.full_platform_active',
          params: { org: o.name },
          paramsByLocale: { zh: { org: o.name_zh || o.name } },
        },
        route: '/',
      },
      { sql },
    ).catch(() => {
      /* in-app row is best-effort */
    })
  }
  return { emailed }
}

export interface FullPlatformConversion {
  orgId: string
  plan: (typeof PAID_PLANS)[number]
  /** New seat limit; undefined keeps the current one. */
  seats?: number
  reason: string | null
  operator: { sub: string; email: string }
  ip: string | null
}

/**
 * Convert a trial organisation to the full platform from the operator console,
 * in ONE transaction: the plan (and seat limit, when given) is set, the trial
 * end cleared — read-only lifts at once — every open full-platform request is
 * closed as 'converted', and the change is audited on both sides. A guard
 * re-checks `plan = 'trial'` inside the transaction, so a concurrent
 * conversion answers 409 not_on_trial instead of converting twice.
 *
 * The client is told afterwards (announceFullPlatformActive), best-effort.
 */
export async function convertToFullPlatform(
  sql: Sql,
  c: FullPlatformConversion,
): Promise<{ closedRequestIds: string[]; requesterId: string | null }> {
  const before = (await sql`
    SELECT plan, seat_limit, trial_ends_at FROM organisations WHERE id = ${c.orgId} AND kind = 'tenant'
  `) as Array<{ plan: string; seat_limit: number | null; trial_ends_at: string | Date | null }>
  const org = before.at(0)
  if (!org) throw new AppError(404, 'not_found', { log: `tenant ${c.orgId} not found` })
  if (org.plan !== 'trial') throw new AppError(409, 'not_on_trial', { details: { plan: org.plan } })
  const open = await openRequestOf(sql, c.orgId)
  const seatLimit = c.seats ?? org.seat_limit
  const details = {
    plan: c.plan,
    seatLimit,
    previousPlan: org.plan,
    previousSeatLimit: org.seat_limit,
    previousTrialEnd: iso(org.trial_ends_at),
    reason: c.reason,
    upgradeRequestId: open?.id ?? null,
    source: 'console',
  }
  let results: unknown[][]
  try {
    results = await sql.transaction([
      sql`SELECT nexus_guard(EXISTS (SELECT 1 FROM organisations WHERE id = ${c.orgId} AND kind = 'tenant' AND plan = 'trial'), 'not_on_trial')`,
      sql`UPDATE organisations SET plan = ${c.plan}, seat_limit = ${seatLimit}, trial_ends_at = NULL
          WHERE id = ${c.orgId} AND kind = 'tenant'`,
      sql`UPDATE upgrade_requests SET status = 'converted', handled_by = ${c.operator.sub}, handled_at = now()
          WHERE org_id = ${c.orgId} AND status IN ('open', 'contacted')
          RETURNING id, requested_by`,
      platformAuditQuery(sql, {
        operator: c.operator,
        action: 'tenant.convert_full_platform',
        targetOrgId: c.orgId,
        details,
        ip: c.ip,
      }),
      tenantAuditQuery(sql, {
        orgId: c.orgId,
        userId: c.operator.sub,
        action: 'tenant.full_platform_activated',
        resourceType: 'organisation',
        resourceId: c.orgId,
        details: { ...details, operator: c.operator.email },
        ip: c.ip,
      }),
    ])
  } catch (e) {
    if (/nexus_guard:not_on_trial/.test(e instanceof Error ? e.message : String(e)))
      throw new AppError(409, 'not_on_trial', { cause: e })
    throw e
  }
  const closed = (results[2] ?? []) as Array<{ id: string; requested_by: string | null }>
  return {
    closedRequestIds: closed.map((r) => r.id),
    requesterId: closed.find((r) => r.requested_by)?.requested_by ?? null,
  }
}
