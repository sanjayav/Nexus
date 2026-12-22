/**
 * Subscription state — one pure computation for the API (session payload,
 * read-only gate, trial reminders) and the SPA (trial banner, plan page), so
 * both always agree on "how many days are left" and "is this org read-only".
 *
 *   plan 'trial' + an end date in the future  → state 'trial', daysLeft ≥ 1
 *   plan 'trial' + end date reached           → state 'trial_expired', daysLeft 0 (read-only)
 *   plan 'trial' + no end date                → state 'trial', daysLeft null (operator-provisioned; never expires)
 *   plan 'standard' | 'enterprise'            → state 'active', daysLeft null
 *
 * `daysLeft` counts started days: 1 ms before the end it is 1, at the end it
 * is 0 and the org is expired.
 */

export const PLANS = ['trial', 'standard', 'enterprise'] as const
export type Plan = (typeof PLANS)[number]
export const PAID_PLANS = ['standard', 'enterprise'] as const
export type PaidPlan = (typeof PAID_PLANS)[number]

export type SubscriptionState = 'trial' | 'trial_expired' | 'active'

/** Length of a self-serve trial. */
export const TRIAL_DAYS = 90
/** Seats a self-serve trial organisation may fill (users + open invitations). */
export const TRIAL_SEAT_LIMIT = 10
/** Days an operator may add to a trial in one extension. */
export const TRIAL_EXTENSION_MAX_DAYS = 180

/** Reminders sent by the daily trial job, most urgent last. */
export const TRIAL_NOTICE_KINDS = ['d14', 'd7', 'd1', 'expired'] as const
export type TrialNoticeKind = (typeof TRIAL_NOTICE_KINDS)[number]

/** Upgrade-request statuses that count as "still open" (one per org). */
export const OPEN_UPGRADE_STATUSES = ['open', 'contacted'] as const
export const UPGRADE_STATUSES = ['open', 'contacted', 'converted', 'declined'] as const
export type UpgradeStatus = (typeof UPGRADE_STATUSES)[number]

export interface Subscription {
  plan: Plan
  state: SubscriptionState
  /** ISO timestamp, or null when the plan has no trial end. */
  trialEndsAt: string | null
  /** Whole days left (rounded up) while on a dated trial; 0 once expired; null otherwise. */
  daysLeft: number | null
  /** An open request for the full platform exists. */
  upgradeRequested: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000

export function parsePlan(value: unknown): Plan {
  return value === 'trial' || value === 'enterprise' ? value : 'standard'
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (value == null || value === '') return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function subscriptionOf(
  input: { plan: unknown; trialEndsAt: string | Date | null | undefined; upgradeRequested?: boolean },
  now: Date = new Date(),
): Subscription {
  const plan = parsePlan(input.plan)
  const upgradeRequested = Boolean(input.upgradeRequested)
  const end = plan === 'trial' ? toDate(input.trialEndsAt) : null
  if (plan !== 'trial') return { plan, state: 'active', trialEndsAt: null, daysLeft: null, upgradeRequested }
  if (!end) return { plan, state: 'trial', trialEndsAt: null, daysLeft: null, upgradeRequested }
  const remaining = end.getTime() - now.getTime()
  if (remaining <= 0)
    return { plan, state: 'trial_expired', trialEndsAt: end.toISOString(), daysLeft: 0, upgradeRequested }
  return {
    plan,
    state: 'trial',
    trialEndsAt: end.toISOString(),
    daysLeft: Math.ceil(remaining / DAY_MS),
    upgradeRequested,
  }
}

/** True when the organisation may only read (expired trial). */
export function isReadOnly(sub: Pick<Subscription, 'state'>): boolean {
  return sub.state === 'trial_expired'
}

/**
 * The reminder that is due now, or null. Only the most urgent one is returned,
 * so a job that missed a few days sends one notice, not a burst.
 */
export function dueTrialNotice(sub: Pick<Subscription, 'state' | 'daysLeft'>): TrialNoticeKind | null {
  if (sub.state === 'trial_expired') return 'expired'
  if (sub.state !== 'trial' || sub.daysLeft == null) return null
  if (sub.daysLeft <= 1) return 'd1'
  if (sub.daysLeft <= 7) return 'd7'
  if (sub.daysLeft <= 14) return 'd14'
  return null
}
