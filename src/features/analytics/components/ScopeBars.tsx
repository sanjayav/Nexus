import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import ChartFrame, { useChartTheme } from '../../../ui/ChartFrame'
import { useScopeStack } from '../../../components/shared/scopeStack'
import { Skeleton } from '../../../ui/Skeleton'
import useFirstView from './useFirstView'

/**
 * ScopeBars — stacked Scope 1/2/3 bars on the emerald ordinal scale
 * (s1 darkest → s3 lightest), 2 px gaps between segments, 4 px top radius on
 * the top segment, horizontal grid only, bars grow on first view. Bars are
 * capped at 56 px so one or two sites do not turn into slabs.
 */
export interface ScopeRow {
  label: string
  s1: number
  s2: number
  s3: number
}

export interface ScopeBarsProps {
  rows: ScopeRow[]
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  footnote?: ReactNode
  height?: number
  unit?: string
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  emptyTitle?: string
  emptyBody?: string
  className?: string
}

export default function ScopeBars({
  rows,
  title,
  subtitle,
  actions,
  footnote,
  height = 240,
  unit = 'tCO2e',
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyBody,
  className = '',
}: ScopeBarsProps) {
  const ct = useChartTheme()
  const stack = useScopeStack()
  const [ref, seen] = useFirstView()
  const many = rows.length > 4
  return (
    <div ref={ref} className={className}>
      {!seen ? (
        <div className="surface-paper p-5">
          <Skeleton className="w-full" height={height + 44} rounded="lg" />
        </div>
      ) : (
        <ChartFrame
          title={title}
          subtitle={subtitle}
          actions={actions}
          footnote={footnote}
          height={height}
          loading={loading}
          error={error}
          onRetry={onRetry}
          empty={!loading && !error && rows.length === 0}
          emptyTitle={emptyTitle}
          emptyBody={emptyBody}
          legend={stack.legend}
        >
          <BarChart data={rows} margin={{ ...ct.margin, bottom: many ? 8 : 0 }} barCategoryGap="28%" maxBarSize={56}>
            <CartesianGrid {...ct.grid} />
            <XAxis
              dataKey="label"
              {...ct.xAxis}
              interval={0}
              tickFormatter={(v: string) => (many && v.length > 10 ? v.slice(0, 9) + '…' : v)}
            />
            <YAxis {...ct.yAxis} />
            <Tooltip {...ct.tooltip({ unit })} />
            {stack.series.map((sc, i) => (
              <Bar
                key={sc.key}
                dataKey={sc.key}
                name={sc.label}
                fill={sc.color}
                {...stack.segment}
                radius={i === stack.series.length - 1 ? [4, 4, 0, 0] : undefined}
                isAnimationActive
                animationDuration={500}
                animationBegin={i * 60}
              />
            ))}
          </BarChart>
        </ChartFrame>
      )}
    </div>
  )
}
