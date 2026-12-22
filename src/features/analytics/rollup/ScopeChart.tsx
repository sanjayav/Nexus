import { useTranslation } from 'react-i18next'
import { Bar, BarChart, Cell, LabelList, Tooltip, XAxis, YAxis } from 'recharts'
import ChartFrame, { chartColors, useChartTheme } from '../../../ui/ChartFrame'
import { useFmt } from '../../../lib/fmt'
import type { ScopeTotal } from './model'

const SCOPE_COLOR = [chartColors.s1, chartColors.s2, chartColors.s3]

/**
 * Consolidated Scope 1/2/3 for the group, equity-weighted. One bar per scope
 * with the exact value labelled; selecting a bar opens that disclosure below.
 */
export default function ScopeChart({
  scopes,
  selected,
  onSelect,
}: {
  scopes: ScopeTotal[]
  selected: string | null
  onSelect: (qid: string) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const ct = useChartTheme()
  const unit = scopes.find((s) => s.unit)?.unit ?? 'tCO2e'
  const data = scopes.map((s) => ({ ...s, label: t(`rollup.scope.s${s.scope}`) }))

  return (
    <ChartFrame
      title={t('rollup.scope.title')}
      subtitle={t('rollup.scope.subtitle', { unit: f.unit(unit) })}
      height={156}
      empty={!scopes.some((s) => s.has)}
      emptyTitle={t('rollup.scope.emptyTitle')}
      emptyBody={t('rollup.scope.emptyBody')}
      footnote={t('rollup.scope.footnote')}
    >
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 0, right: 120, bottom: 0, left: 0 }}
        barCategoryGap={12}
        maxBarSize={28}
      >
        <XAxis type="number" hide domain={[0, 'dataMax']} />
        <YAxis type="category" dataKey="label" {...ct.yAxis} width={72} tickFormatter={undefined} />
        <Tooltip {...ct.tooltip({ format: (n) => f.exact(n), unit })} cursor={{ fill: 'var(--bg-hover)' }} />
        <Bar
          dataKey="value"
          name={t('rollup.groupTotal')}
          {...ct.bar}
          radius={[0, 4, 4, 0]}
          minPointSize={2}
          cursor="pointer"
          onClick={(d: { qid?: string }) => {
            if (d.qid) onSelect(d.qid)
          }}
        >
          {data.map((s) => (
            <Cell
              key={s.scope}
              fill={SCOPE_COLOR[s.scope - 1]}
              fillOpacity={selected && selected !== s.qid ? 0.55 : 1}
            />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            formatter={(v: unknown) => f.exact(Number(v), unit, { precision: 1 }).replace(' ', '\u00A0')}
            style={{ fill: 'var(--text-primary)', fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
          />
        </Bar>
      </BarChart>
    </ChartFrame>
  )
}
