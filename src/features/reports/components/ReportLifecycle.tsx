import { useTranslation } from 'react-i18next'
import type { ReportState } from '../../../../shared/reports/lifecycle'
import { LifecycleStepper } from '../../../ui'
import { LIFECYCLE, lifecycleIndex } from '../present'

/**
 * Draft → read-through → sign-off → locked → published, with the freeze
 * point drawn before sign-off: from there on the content is a hashed,
 * read-only version. `compact` is the one-line form for cards.
 */
export default function ReportLifecycle({
  state,
  compact = false,
  className = '',
}: {
  state: ReportState
  compact?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <LifecycleStepper
      variant="inline"
      compact={compact}
      className={className}
      steps={LIFECYCLE.map((s) => ({ id: s, label: t(`reports.lifecycle.step.${s}`) }))}
      current={lifecycleIndex(state)}
      complete={state === 'published'}
      lockBefore="pending_signoff"
      lockLabel={t('reports.lifecycle.freezePoint')}
      aria-label={t('reports.lifecycle.aria')}
    />
  )
}
