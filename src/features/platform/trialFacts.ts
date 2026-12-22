import type { TenantRow } from './api'

/** The console flags a trial amber from this many days left (same as the client banner). */
export const URGENT_TRIAL_DAYS = 7

export const isOnTrial = (x: Pick<TenantRow, 'plan'>) => x.plan === 'trial'
export const isTrialExpired = (x: Pick<TenantRow, 'subscriptionState'>) => x.subscriptionState === 'trial_expired'
export const needsAttention = (x: Pick<TenantRow, 'health'>) => (x.health ?? []).some((h) => h !== 'suspended')
export const isSettingUp = (x: Pick<TenantRow, 'status' | 'setup'>) => x.status === 'active' && !x.setup?.kickedOff
