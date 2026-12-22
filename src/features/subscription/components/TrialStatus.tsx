import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import { Meter, NumberTicker, SealCheck } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { SubscriptionDto } from '../api'
import { URGENT_DAYS, trialElapsedPercent, trialLengthDays } from '../trial'

/**
 * The lead of /settings/workspace-access: how much of the free trial is left
 * (one big number and a progress meter), that it has ended (read-only), or
 * that the organisation has the full platform. Never shows `plan`.
 */
export default function TrialStatus({ sub }: { sub: SubscriptionDto }) {
  const { t } = useTranslation()
  const f = useFmt()

  if (sub.state === 'active') {
    return (
      <div className="flex items-start gap-4" data-testid="trial-status" data-state="full">
        <SealCheck size={44} ripple />
        <div>
          <p className="type-h2 text-[var(--text-primary)]">{t('subscription.status.fullTitle')}</p>
          <p className="mt-1 max-w-[60ch] text-lead text-[var(--text-secondary)]">
            {t('subscription.status.fullBody')}
          </p>
        </div>
      </div>
    )
  }

  if (sub.state === 'trial_expired') {
    return (
      <div className="flex items-start gap-4" data-testid="trial-status" data-state="expired">
        <span className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--status-warning-soft)] text-[var(--status-warning)]">
          <Lock className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <p className="type-h2 text-[var(--text-primary)]">
            {t('subscription.status.expiredTitle', { date: f.date(sub.trialEndsAt) })}
          </p>
          <p className="mt-1 max-w-[60ch] text-lead text-[var(--text-secondary)]">
            {t('subscription.status.expiredBody')}
          </p>
        </div>
      </div>
    )
  }

  // An operator-provisioned trial with no end date never expires.
  if (sub.daysLeft == null) {
    return (
      <div data-testid="trial-status" data-state="open-trial">
        <p className="type-h2 text-[var(--text-primary)]">{t('subscription.status.openTrialTitle')}</p>
        <p className="mt-1 max-w-[60ch] text-lead text-[var(--text-secondary)]">
          {t('subscription.status.openTrialBody')}
        </p>
      </div>
    )
  }

  const total = trialLengthDays(sub.trialStartedAt, sub.trialEndsAt)
  const elapsed = trialElapsedPercent(sub.trialStartedAt, sub.trialEndsAt)
  const urgent = sub.daysLeft <= URGENT_DAYS
  const dayOf = Math.min(total, Math.max(1, total - sub.daysLeft + 1))
  return (
    <div
      className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-end md:gap-10"
      data-testid="trial-status"
      data-state={urgent ? 'urgent' : 'trial'}
    >
      <div>
        <p className="text-small text-[var(--text-secondary)]">{t('subscription.status.trialLabel')}</p>
        <p className="mt-1 flex items-baseline gap-2">
          <span className="type-display tabular-nums text-[var(--text-primary)]">
            <NumberTicker
              value={sub.daysLeft}
              aria-label={t('subscription.status.daysLeftAria', { count: sub.daysLeft })}
            />
          </span>
          <span className="type-h3 text-[var(--text-secondary)]">
            {t('subscription.status.daysLeftUnit', { count: sub.daysLeft })}
          </span>
        </p>
      </div>
      <div className="min-w-0 max-w-[560px]">
        <Meter
          value={elapsed}
          tone={urgent ? 'warning' : 'brand'}
          size="md"
          caption={t('subscription.status.dayOf', { day: dayOf, total })}
          valueText={t('subscription.status.endsOn', { date: f.date(sub.trialEndsAt) })}
          label={t('subscription.status.meterLabel')}
        />
        <p className="mt-2 text-caption text-[var(--text-tertiary)]">
          {sub.trialStartedAt
            ? t('subscription.status.startedOn', { date: f.date(sub.trialStartedAt) })
            : t('subscription.status.trialNote')}
        </p>
      </div>
    </div>
  )
}
