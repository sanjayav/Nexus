import { useTranslation } from 'react-i18next'
import { StatusPill } from '../../../ui'
import type { TenantTrialFacts } from '../api'
import { URGENT_TRIAL_DAYS } from '../trialFacts'

/**
 * A tenant's trial at a glance (operator console): days left (amber in the
 * last week), expired, or an open-ended operator trial; plus "Self-serve"
 * for organisations that signed themselves up.
 */
export default function TrialBadge({
  facts,
  plan,
  showSource = true,
}: {
  facts: TenantTrialFacts
  plan: string
  showSource?: boolean
}) {
  const { t } = useTranslation()
  if (plan !== 'trial') return null
  const pill =
    facts.subscriptionState === 'trial_expired' ? (
      <StatusPill tone="danger" size="sm">
        {t('console.trial.expired')}
      </StatusPill>
    ) : facts.daysLeft == null ? (
      <StatusPill tone="neutral" size="sm">
        {t('console.trial.openEnded')}
      </StatusPill>
    ) : (
      <StatusPill tone={facts.daysLeft <= URGENT_TRIAL_DAYS ? 'warning' : 'info'} size="sm" dot>
        {t('console.trial.daysLeft', { count: facts.daysLeft })}
      </StatusPill>
    )
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="trial-badge">
      {pill}
      {showSource && facts.signupSource === 'self_serve' && (
        <StatusPill tone="neutral" size="sm">
          {t('console.trial.selfServe')}
        </StatusPill>
      )}
    </span>
  )
}
