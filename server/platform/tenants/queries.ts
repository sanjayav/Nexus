/**
 * Tenant metadata for the platform console: the list, one tenant, health flags.
 * Operators never receive tenant ESG data (values, evidence, narratives,
 * reports) — only organisation metadata, membership counts and setup progress.
 * Everything here is control-plane data (the primary database).
 */
import type { Sql } from '../db.js'
import { orgRegion } from '../db.js'
import { PLATFORM_ORG_ID } from '../../http/route.js'
import { computeSetupState } from '../../setup/state.js'
import { subscriptionOf, type SubscriptionState } from '../../../shared/subscription.js'

export interface TenantRow {
  id: string
  name: string
  nameZh: string | null
  legalName: string | null
  legalNameZh: string | null
  slug: string
  status: string
  plan: string
  region: string
  market: 'cn' | 'global'
  residency: string | null
  seatLimit: number | null
  uscc: string | null
  licensedFrameworks: string[] | null
  createdAt: string
  provisionedAt: string | null
  suspendedAt: string | null
  suspendedReason: string | null
  members: number
  admins: number
  pendingInvites: number
  expiredInvites: number
  lastActivity: string | null
  kickoffAt: string | null
  /** Trial bookkeeping (README §7.9). */
  signupSource: 'operator' | 'self_serve'
  trialStartedAt: string | null
  trialEndsAt: string | null
  subscriptionState: SubscriptionState
  daysLeft: number | null
  upgradeRequested: boolean
}

const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null)
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export async function tenantRows(sql: Sql, tenantId: string | null): Promise<TenantRow[]> {
  const rows = await sql`
    SELECT o.id, o.name, o.name_zh, o.legal_name, o.legal_name_zh, o.slug, o.status, o.plan, o.region, o.seat_limit, o.uscc,
           o.licensed_frameworks, o.created_at, o.provisioned_at, o.suspended_at, o.suspended_reason,
           s.market, s.data_residency_region, st.kickoff_at, o.signup_source, o.trial_started_at, o.trial_ends_at,
           EXISTS (SELECT 1 FROM upgrade_requests ur WHERE ur.org_id = o.id AND ur.status IN ('open', 'contacted')) AS upgrade_requested,
           (SELECT count(*) FROM users u WHERE u.org_id = o.id AND u.is_active = true)::int AS members,
           (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
             WHERE u.org_id = o.id AND u.is_active = true AND r.slug = 'platform_admin')::int AS admins,
           (SELECT count(*) FROM invitations i WHERE i.org_id = o.id AND i.status = 'pending' AND i.expires_at > now())::int AS pending_invites,
           (SELECT count(*) FROM invitations i WHERE i.org_id = o.id AND (i.status = 'expired' OR (i.status = 'pending' AND i.expires_at <= now())))::int AS expired_invites,
           (SELECT max(a.created_at) FROM audit_log a WHERE a.org_id = o.id) AS last_activity
    FROM organisations o
    LEFT JOIN org_settings s ON s.org_id = o.id
    LEFT JOIN org_setup_state st ON st.org_id = o.id
    WHERE o.kind = 'tenant' AND o.id <> ${PLATFORM_ORG_ID} AND (${tenantId}::uuid IS NULL OR o.id = ${tenantId}::uuid)
    ORDER BY o.created_at DESC
    LIMIT 500
  `
  const now = new Date()
  return rows.map((r): TenantRow => {
    const sub = subscriptionOf(
      {
        plan: r.plan,
        trialEndsAt: r.trial_ends_at as string | Date | null,
        upgradeRequested: r.upgrade_requested === true,
      },
      now,
    )
    return {
      id: String(r.id),
      name: String(r.name),
      nameZh: text(r.name_zh),
      legalName: text(r.legal_name),
      legalNameZh: text(r.legal_name_zh),
      slug: String(r.slug),
      status: String(r.status),
      plan: String(r.plan),
      region: orgRegion(r.region),
      market: r.market === 'cn' ? 'cn' : 'global',
      residency: text(r.data_residency_region),
      seatLimit: (r.seat_limit as number | null) ?? null,
      uscc: text(r.uscc),
      licensedFrameworks: (r.licensed_frameworks as string[] | null) ?? null,
      createdAt: iso(r.created_at) ?? now.toISOString(),
      provisionedAt: iso(r.provisioned_at),
      suspendedAt: iso(r.suspended_at),
      suspendedReason: text(r.suspended_reason),
      members: Number(r.members),
      admins: Number(r.admins),
      pendingInvites: Number(r.pending_invites),
      expiredInvites: Number(r.expired_invites),
      lastActivity: iso(r.last_activity),
      kickoffAt: iso(r.kickoff_at),
      signupSource: r.signup_source === 'self_serve' ? 'self_serve' : 'operator',
      trialStartedAt: iso(r.trial_started_at),
      trialEndsAt: sub.trialEndsAt,
      subscriptionState: sub.state,
      daysLeft: sub.daysLeft,
      upgradeRequested: sub.upgradeRequested,
    }
  })
}

export async function tenantRow(sql: Sql, id: string): Promise<TenantRow | null> {
  return (await tenantRows(sql, id)).at(0) ?? null
}

/** Health flags an operator acts on (explained in the console). */
export function healthOf(t: TenantRow, setupCompleted: number): string[] {
  if (t.status === 'suspended') return ['suspended']
  const flags: string[] = []
  if (t.admins === 0) flags.push('no_active_admin')
  if (t.expiredInvites > 0) flags.push('invites_expired')
  const since = t.provisionedAt ?? t.createdAt
  if (!t.kickoffAt && Date.now() - new Date(since).getTime() > 7 * 24 * 3600 * 1000 && setupCompleted < 7)
    flags.push('setup_stalled')
  return flags
}

export async function listTenants(sql: Sql) {
  const out = []
  for (const t of await tenantRows(sql, null)) {
    const s = await computeSetupState(sql, t.id)
    const completed = s?.completed ?? 0
    out.push({
      ...t,
      setup: { completed, total: s?.total ?? 7, kickedOff: Boolean(s?.kickoffAt) },
      health: healthOf(t, completed),
    })
  }
  return out
}
