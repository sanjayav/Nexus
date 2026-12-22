import { useTranslation } from 'react-i18next'
import type { ReportingPeriod } from '../../../lib/api/org'
import { useFmt } from '../../../lib/fmt'
import { LifecycleStepper } from '../../../ui'
import { LIFECYCLE, reachedAt } from './lifecycle'

/**
 * A reporting period's five stages on the track stepper: `lg` on the lead
 * card (labels + the date each stage was reached), `sm` in list rows.
 */
export default function PeriodLifecycle({ period, size = 'sm' }: { period: ReportingPeriod; size?: 'sm' | 'lg' }) {
  const { t } = useTranslation()
  const f = useFmt()
  const steps = LIFECYCLE.map((s) => {
    const at = size === 'lg' ? reachedAt(period, s) : null
    return { id: s, label: t(`periods.status.${s}`), caption: at ? f.date(at) : undefined }
  })
  return (
    <LifecycleStepper
      steps={steps}
      current={LIFECYCLE.indexOf(period.status)}
      size={size}
      aria-label={t('periods.lifecycle.label')}
    />
  )
}
