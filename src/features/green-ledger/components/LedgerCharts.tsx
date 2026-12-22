import { Bar, BarChart, CartesianGrid, LabelList, Tooltip, XAxis, YAxis } from 'recharts'
import { useTranslation } from 'react-i18next'
import ChartFrame, { chartColors, useChartTheme } from '../../../ui/ChartFrame'
import { useFmt } from '../../../lib/fmt'
import type { GreenInstrumentType, GreenLedgerTotals } from '../api'

/** Both charts share one height so the pair lines up. */
const CHART_HEIGHT = 232
const INSTRUMENT_ORDER: GreenInstrumentType[] = ['gec', 'green_power_trade', 'irec', 'ppa', 'other']

/**
 * Two single-series bar charts (one leaf hue each, values labelled at the bar
 * end): certified green power by instrument, and retired credits by vintage.
 * The records table below is their table view.
 */
export default function LedgerCharts({ totals }: { totals: GreenLedgerTotals }) {
  const { t } = useTranslation()
  const f = useFmt()
  const ct = useChartTheme()

  const byInstrument = INSTRUMENT_ORDER.map((k) => ({
    key: k,
    label: t(`greenLedger.instrumentsShort.${k}`),
    mwh: totals.certificates.by_type[k] ?? 0,
  })).filter((r) => r.mwh > 0)

  const byVintage = Object.entries(totals.credits.by_vintage)
    .map(([vintage, tco2e]) => ({ vintage, tco2e }))
    .sort((a, b) => a.vintage.localeCompare(b.vintage))

  const ccer = totals.credits.ccer_retired_tco2e
  const retired = totals.credits.retired_tco2e

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartFrame
        title={t('greenLedger.charts.instrumentTitle')}
        subtitle={t('greenLedger.charts.instrumentSubtitle')}
        height={CHART_HEIGHT}
        empty={byInstrument.length === 0}
        emptyTitle={t('greenLedger.charts.instrumentEmpty')}
      >
        <BarChart
          data={byInstrument}
          layout="vertical"
          margin={{ top: 0, right: 72, bottom: 0, left: 0 }}
          barCategoryGap={10}
        >
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" {...ct.yAxis} width={168} tickFormatter={undefined} />
          <Tooltip
            {...ct.tooltip({ unit: 'MWh', format: (n) => f.number(n, { maxFraction: 0 }) })}
            cursor={{ fill: 'var(--bg-hover)' }}
          />
          <Bar
            dataKey="mwh"
            name={t('greenLedger.cols.mwh')}
            fill={chartColors.s2}
            {...ct.bar}
            radius={[0, 4, 4, 0]}
            maxBarSize={22}
          >
            <LabelList
              dataKey="mwh"
              position="right"
              offset={8}
              className="tabular-nums"
              fill="var(--text-secondary)"
              fontSize={12}
              formatter={(v: unknown) => f.number(Number(v), { maxFraction: 0 })}
            />
          </Bar>
        </BarChart>
      </ChartFrame>

      <ChartFrame
        title={t('greenLedger.charts.vintageTitle')}
        subtitle={t('greenLedger.charts.vintageSubtitle')}
        height={CHART_HEIGHT}
        empty={byVintage.length === 0}
        emptyTitle={t('greenLedger.charts.vintageEmpty')}
        footnote={
          retired > 0
            ? t('greenLedger.charts.ccerShare', {
                ccer: f.number(ccer, { maxFraction: 0 }),
                total: f.number(retired, { maxFraction: 0 }),
              })
            : undefined
        }
      >
        <BarChart data={byVintage} margin={{ ...ct.margin, top: 20 }} barCategoryGap="28%">
          <CartesianGrid {...ct.grid} />
          <XAxis dataKey="vintage" {...ct.xAxis} />
          <YAxis {...ct.yAxis} />
          <Tooltip
            {...ct.tooltip({ unit: 'tCO2e', format: (n) => f.number(n, { maxFraction: 0 }) })}
            cursor={{ fill: 'var(--bg-hover)' }}
          />
          <Bar
            dataKey="tco2e"
            name={t('greenLedger.charts.retiredSeries')}
            fill={chartColors.s2}
            {...ct.bar}
            maxBarSize={40}
          >
            <LabelList
              dataKey="tco2e"
              position="top"
              offset={6}
              fill="var(--text-secondary)"
              fontSize={12}
              formatter={(v: unknown) => f.compact(Number(v))}
            />
          </Bar>
        </BarChart>
      </ChartFrame>
    </div>
  )
}
