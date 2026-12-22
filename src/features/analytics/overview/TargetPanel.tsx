import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import TargetGapChart from '../components/TargetGapChart'
import type { TargetGap } from '../components/targetGap'

/** Primary climate target against actuals on the scopes it covers. */
export default function TargetPanel({ gap }: { gap: TargetGap }) {
  const { t } = useTranslation()
  const f = useFmt()
  const { target } = gap
  const subtitle =
    target.scope_coverage && target.label.includes(target.scope_coverage)
      ? target.label
      : `${target.label} · ${target.scope_coverage || t('analytics.target.allScopes')}`
  return (
    <TargetGapChart
      gap={gap}
      title={t('analytics.target.title')}
      subtitle={subtitle}
      actions={
        gap.onTrack == null ? (
          <StatusPill tone="neutral">{t('analytics.target.noActuals')}</StatusPill>
        ) : (
          <StatusPill tone={gap.onTrack ? 'success' : 'danger'} dot>
            {gap.onTrack ? t('analytics.target.onPathway') : t('analytics.target.behindPathway')}
          </StatusPill>
        )
      }
      footnote={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {gap.requiredAnnual != null && (
            <span>
              {t('analytics.target.stats.requiredAbatement')}{' '}
              <strong className="font-medium tabular-nums text-[var(--text-primary)]">
                {f.value(gap.requiredAnnual, target.baseline_unit, { compact: true })}
              </strong>
              {t('analytics.target.perYearSuffix')}
            </span>
          )}
          <span>
            {t('analytics.target.stats.yearsToTarget')}{' '}
            <strong className="font-medium tabular-nums text-[var(--text-primary)]">
              {f.number(gap.yearsRemaining)}
            </strong>
          </span>
          <Link
            to="/admin/targets"
            className="ml-auto inline-flex items-center gap-1 font-medium text-[var(--color-brand)] hover:underline"
          >
            {t('analytics.target.manageLink')} <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        </div>
      }
    />
  )
}
