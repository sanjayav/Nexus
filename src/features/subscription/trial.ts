/**
 * Trial presentation rules, pure so the banner, the workspace-access page and
 * their tests agree. The facts (state, days left) come from the session's
 * `subscription` (shared/subscription.ts subscriptionOf) or GET /api/billing.
 * `plan` is never shown to clients.
 */
import { TRIAL_DAYS, type Subscription } from '../../../shared/subscription'

/** From this many days left the trial banner turns urgent. */
export const URGENT_DAYS = 7

export type TrialBannerState =
  | { kind: 'trial'; daysLeft: number; urgent: boolean; requested: boolean; endsAt: string | null }
  | { kind: 'expired'; requested: boolean; endsAt: string | null }

/**
 * What the shell banner shows, or null for no banner: full-platform
 * organisations and operator-provisioned trials without an end date see none.
 */
export function trialBannerState(
  sub: Pick<Subscription, 'state' | 'daysLeft' | 'upgradeRequested' | 'trialEndsAt'> | null | undefined,
): TrialBannerState | null {
  if (!sub) return null
  if (sub.state === 'trial_expired')
    return { kind: 'expired', requested: sub.upgradeRequested, endsAt: sub.trialEndsAt }
  if (sub.state === 'trial' && sub.daysLeft != null) {
    return {
      kind: 'trial',
      daysLeft: sub.daysLeft,
      urgent: sub.daysLeft <= URGENT_DAYS,
      requested: sub.upgradeRequested,
      endsAt: sub.trialEndsAt,
    }
  }
  return null
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Share of the trial already used, 0–100. Without a recorded start the trial
 * is assumed to have started TRIAL_DAYS before its end (the self-serve length).
 */
export function trialElapsedPercent(startedAt: string | null, endsAt: string | null, now: Date = new Date()): number {
  if (!endsAt) return 0
  const end = new Date(endsAt).getTime()
  if (Number.isNaN(end)) return 0
  const parsedStart = startedAt ? new Date(startedAt).getTime() : Number.NaN
  const start = Number.isNaN(parsedStart) ? end - TRIAL_DAYS * DAY_MS : parsedStart
  const span = end - start
  if (span <= 0) return 100
  return Math.min(100, Math.max(0, ((now.getTime() - start) / span) * 100))
}

/** Total length of the trial in whole days (for "day 78 of 90"). */
export function trialLengthDays(startedAt: string | null, endsAt: string | null): number {
  if (!startedAt || !endsAt) return TRIAL_DAYS
  const days = Math.round((new Date(endsAt).getTime() - new Date(startedAt).getTime()) / DAY_MS)
  return Number.isFinite(days) && days > 0 ? days : TRIAL_DAYS
}
