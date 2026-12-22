import { useTranslation } from 'react-i18next'
import { StatLedger } from '../../../ui'
import type { PcafPortfolioSummary } from '../api'
import { dqTone, num, usePcafFormat } from './format'

/** Financed emissions first (the figure that gets reported), then its quality and coverage. */
export default function PcafKpis({ summary }: { summary: PcafPortfolioSummary }) {
  const { t } = useTranslation()
  const { money } = usePcafFormat()
  const dq = num(summary.weighted_data_quality)
  return (
    <StatLedger
      aria-label={t('pcaf.kpi.label')}
      items={[
        {
          id: 'financed',
          label: t('pcaf.kpi.totalFinanced'),
          value: num(summary.total_financed_emissions),
          // The reported figure: exact, never compacted to 万 / K.
          format: 'number',
          precision: 0,
          unit: 'tCO₂e',
          tone: 'brand',
          hint: t('pcaf.kpi.totalFinancedSubtle'),
        },
        {
          id: 'dq',
          label: t('pcaf.kpi.weightedDq'),
          value: dq,
          format: 'number',
          precision: 2,
          tone: dqTone(dq || 5),
          hint: t('pcaf.kpi.weightedDqSubtle'),
        },
        {
          id: 'coverage',
          label: t('pcaf.kpi.coverage'),
          value: num(summary.coverage_reported_pct),
          format: 'percent',
          precision: 1,
          tone: 'info',
          hint: t('pcaf.kpi.coverageSubtle'),
        },
        {
          id: 'outstanding',
          label: t('pcaf.kpi.outstanding'),
          value: num(summary.total_outstanding),
          format: (n: number) => money(n),
          tone: 'neutral',
          hint: t('pcaf.kpi.assetCount', { count: summary.asset_count }),
        },
      ]}
    />
  )
}
