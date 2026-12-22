import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Clock, Lock } from 'lucide-react'
import { Banner, Button } from '../../ui'
import { useFmt } from '../../lib/fmt'
import type { TrialBannerState } from './trial'

export const WORKSPACE_ACCESS_PATH = '/settings/workspace-access'

/**
 * The app-wide trial banner (rendered into the shell banner slot by
 * TrialNotices). Calm while the trial runs, urgent in its last week, and a
 * read-only explanation once it has ended. One action: "Request full
 * platform" (or "View request" once sent). No prices, no plan names.
 */
export default function TrialBanner({ state, onDismiss }: { state: TrialBannerState; onDismiss?: () => void }) {
  const { t } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const date = f.date(state.endsAt)

  const cta = (
    <Button
      size="xs"
      variant="secondary"
      className="whitespace-nowrap"
      onClick={() => void navigate(WORKSPACE_ACCESS_PATH)}
      data-testid="trial-banner-cta"
    >
      {state.requested ? t('subscription.banner.viewRequest') : t('subscription.banner.request')}
    </Button>
  )

  if (state.kind === 'expired') {
    return (
      <div data-testid="trial-banner" data-state="expired">
        <Banner
          variant="shell"
          tone="warning"
          icon={<Lock />}
          title={t('subscription.banner.expiredTitle')}
          action={cta}
        >
          {state.requested ? t('subscription.banner.expiredRequested') : t('subscription.banner.expiredBody')}
        </Banner>
      </div>
    )
  }

  const body = state.requested
    ? t('subscription.banner.requested')
    : state.urgent
      ? t('subscription.banner.urgentBody', { date })
      : t('subscription.banner.calmBody')

  return (
    <div data-testid="trial-banner" data-state={state.urgent ? 'urgent' : 'calm'}>
      <Banner
        variant="shell"
        tone={state.urgent ? 'warning' : 'brand'}
        icon={<Clock />}
        title={t('subscription.banner.daysLeft', { count: state.daysLeft })}
        action={cta}
        onDismiss={state.urgent ? undefined : onDismiss}
      >
        {body}
      </Banner>
    </div>
  )
}
