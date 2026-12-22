import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Bar, BarChart, LabelList, Tooltip, XAxis, YAxis } from 'recharts'
import ChartFrame, { chartColors, useChartTheme } from '../../../ui/ChartFrame'
import { useScopeStack } from '../../../components/shared/scopeStack'
import type { PcafPortfolioSummary } from '../api'
import { num, useAssetClassLabel } from './format'

const UNSPLIT = 'var(--chart-8)'

/**
 * Financed emissions per asset class, stacked by scope (Scope 1 / 2 / 3 on
 * the scope ramp) with the part not split by scope in neutral grey. Sorted
 * largest first; the total sits at the end of each bar. The by-class table
 * below is the table view of the same numbers.
 */
export default function FinancedByClassChart({
  rows,
  className = '',
}: {
  rows: PcafPortfolioSummary['by_asset_class']
  className?: string
}) {
  const { t } = useTranslation()
  const ct = useChartTheme()
  const classLabel = useAssetClassLabel()
  const stack = useScopeStack('financed')

  const data = useMemo(
    () =>
      rows
        .map((r) => {
          const s1 = num(r.financed_scope1)
          const s2 = num(r.financed_scope2)
          const s3 = num(r.financed_scope3)
          const total = num(r.financed_total)
          return { name: classLabel(r.asset_class), s1, s2, s3, unsplit: Math.max(0, total - s1 - s2 - s3), total }
        })
        .filter((d) => d.total > 0)
        .sort((a, b) => b.total - a.total),
    [rows, classLabel],
  )

  const hasSplit = data.some((d) => d.s1 + d.s2 + d.s3 > 0)
  const hasUnsplit = data.some((d) => d.unsplit > 0)
  const legend = [
    ...(hasSplit ? stack.legend : []),
    ...(hasUnsplit && hasSplit ? [{ label: t('pcaf.charts.unsplit'), color: UNSPLIT }] : []),
  ]
  const height = Math.max(180, data.length * 44 + 16)
  const segment = {
    ...stack.segment,
    strokeWidth: 2,
    isAnimationActive: ct.bar.isAnimationActive,
    animationDuration: ct.bar.animationDuration,
    maxBarSize: 22,
  }

  return (
    <ChartFrame
      className={className}
      title={t('pcaf.charts.byAssetClass')}
      subtitle={t('pcaf.charts.unit')}
      legend={legend}
      height={height}
      empty={data.length === 0}
      emptyTitle={t('pcaf.charts.empty')}
    >
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 80, bottom: 0, left: 0 }} barCategoryGap={10}>
        <XAxis type="number" hide domain={[0, 'dataMax']} />
        <YAxis type="category" dataKey="name" {...ct.yAxis} tickFormatter={undefined} width={156} interval={0} />
        <Tooltip {...ct.tooltip({ unit: 'tCO2e' })} cursor={{ fill: 'var(--bg-hover)' }} />
        {hasSplit &&
          stack.series.map((sc) => <Bar key={sc.key} dataKey={sc.key} name={sc.label} fill={sc.color} {...segment} />)}
        <Bar
          dataKey="unsplit"
          name={hasSplit ? t('pcaf.charts.unsplit') : t('pcaf.charts.financed')}
          fill={hasSplit ? UNSPLIT : chartColors.s2}
          radius={[0, 4, 4, 0]}
          {...segment}
        >
          <LabelList
            dataKey="total"
            position="right"
            formatter={(v: number) => ct.yAxis.tickFormatter(v)}
            style={{ fill: 'var(--text-secondary)', fontSize: 12, fontWeight: 600 }}
          />
        </Bar>
      </BarChart>
    </ChartFrame>
  )
}
