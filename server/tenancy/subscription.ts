/**
 * An organisation's subscription, read from the database and computed with
 * shared/subscription.ts (the same function the SPA uses).
 */
import type { Sql } from '../platform/db.js'
import { subscriptionOf, type Subscription } from '../../shared/subscription.js'

export interface OrgSubscription extends Subscription {
  signupSource: 'operator' | 'self_serve'
  trialStartedAt: string | null
  /** The shared read-only public demo (organisations.is_public_demo, migration 0506). */
  publicDemo: boolean
}

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null)

export async function loadSubscription(
  sql: Sql,
  orgId: string,
  now: Date = new Date(),
): Promise<OrgSubscription | null> {
  const rows = (await sql`
    SELECT o.plan, o.signup_source, o.trial_started_at, o.trial_ends_at,
           COALESCE((to_jsonb(o)->>'is_public_demo')::boolean, false) AS public_demo,
           EXISTS (SELECT 1 FROM upgrade_requests r WHERE r.org_id = o.id AND r.status IN ('open', 'contacted')) AS upgrade_requested
    FROM organisations o WHERE o.id = ${orgId}
  `) as Array<{
    plan: string
    signup_source: string | null
    trial_started_at: string | Date | null
    trial_ends_at: string | Date | null
    public_demo: boolean | null
    upgrade_requested: boolean
  }>
  const o = rows[0]
  if (!o) return null
  return {
    ...subscriptionOf(
      { plan: o.plan, trialEndsAt: o.trial_ends_at, upgradeRequested: o.upgrade_requested === true },
      now,
    ),
    signupSource: o.signup_source === 'self_serve' ? 'self_serve' : 'operator',
    trialStartedAt: iso(o.trial_started_at),
    publicDemo: o.public_demo === true,
  }
}
