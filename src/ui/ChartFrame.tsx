import { useMemo, type ReactElement, type ReactNode } from 'react'
import { ResponsiveContainer } from 'recharts'
import { useTranslation } from 'react-i18next'
import { useFmt } from '../lib/fmt'
import StateBoundary from './StateBoundary'
import { EMPTY } from '../lib/fmt'
import { Skeleton } from './Skeleton'

/**
 * ChartFrame — the Nexus wrapper around a Recharts chart.
 *
 * Style rules (applied through `useChartTheme()`):
 *   · horizontal gridlines only, 1 px --chart-grid; the category axis is one
 *     hairline baseline, the value axis has no line
 *   · ticks 11 px (12 px in zh), tabular, --chart-axis
 *   · values on marks (`ct.valueLabel`) and in the tooltip use the figure face;
 *     a bar with no value carries no label
 *   · no data: the plot keeps its height and shows its gridlines with one
 *     line of text (`ChartEmpty`), not an illustration
 *   · token colours: scopes are an ordinal lapis scale (s1 → s3), actuals and
 *     targets are ink (targets dashed), risk/gap in --chart-risk; categorical
 *     series use `seriesPalette` (lapis, ochre, sage, ink, then their tints)
 *   · direct end-of-line labels (`endLabel`) instead of detached legends
 *   · area fills 8 % → 0 % (`<AreaGradient/>`), bars with 2 px top radius
 *   · tooltip = floating layer (radius 14, the one shadow), 12 px caption, tabular value
 *   · the frame is flat: one hairline border, no shadow
 *
 *   const ct = useChartTheme()
 *   <ChartFrame title={t('…')} subtitle="tCO₂e" height={260} empty={!rows.length} loading={loading}>
 *     <AreaChart data={rows} margin={ct.margin}>
 *       <defs><AreaGradient id="s1" color={chartColors.s1} /></defs>
 *       <CartesianGrid {...ct.grid} />
 *       <XAxis dataKey="year" {...ct.xAxis} />
 *       <YAxis {...ct.yAxis} />
 *       <Tooltip {...ct.tooltip({ unit: 'tCO2e' })} />
 *       <Area dataKey="scope1" name="Scope 1" stroke={chartColors.s1} fill="url(#s1)" {...ct.series}
 *             label={endLabel('Scope 1', chartColors.s1, rows.length - 1)} />
 *     </AreaChart>
 *   </ChartFrame>
 */

export const chartColors = {
  s1: 'var(--chart-s1)',
  s2: 'var(--chart-s2)',
  s3: 'var(--chart-s3)',
  ink: 'var(--chart-ink)',
  target: 'var(--chart-target)',
  risk: 'var(--chart-risk)',
  band: 'var(--chart-band)',
  c1: 'var(--chart-1)',
  c2: 'var(--chart-2)',
  c3: 'var(--chart-3)',
  c4: 'var(--chart-4)',
  c5: 'var(--chart-5)',
  c6: 'var(--chart-6)',
  c7: 'var(--chart-7)',
  other: 'var(--chart-8)',
  grid: 'var(--chart-grid)',
  axis: 'var(--chart-axis)',
} as const

/**
 * Ordered categorical series: lapis, ochre, sage, ink, then a tint of each.
 * Use `chartColors.other` for the remainder bucket and `s1`–`s3` only for
 * the three emission scopes.
 */
export const seriesPalette = [
  chartColors.c1,
  chartColors.c2,
  chartColors.c3,
  chartColors.c4,
  chartColors.c5,
  chartColors.c6,
  chartColors.c7,
]

export interface LegendKey {
  label: ReactNode
  color: string
  dashed?: boolean
}

export interface ChartFrameProps {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  /** Plot height in px. Default 240. */
  height?: number
  /** Compact key under the title — prefer direct labels when lines ≤ 4. */
  legend?: LegendKey[]
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  empty?: boolean
  emptyTitle?: string
  emptyBody?: string
  footnote?: ReactNode
  /** Paper card chrome. Default true. */
  framed?: boolean
  className?: string
  /** A single Recharts chart element. */
  children: ReactElement
}

export default function ChartFrame({
  title,
  subtitle,
  actions,
  height = 240,
  legend,
  loading,
  error,
  onRetry,
  empty,
  emptyTitle,
  emptyBody,
  footnote,
  framed = true,
  className = '',
  children,
}: ChartFrameProps) {
  const { t } = useTranslation()
  return (
    <figure className={`${framed ? 'surface-paper p-5' : ''} min-w-0 ${className}`}>
      {(title || actions || subtitle) && (
        <figcaption className="flex items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            {title && <div className="type-h3 text-[var(--text-primary)]">{title}</div>}
            {subtitle && <div className="text-caption text-[var(--text-tertiary)] mt-0.5">{subtitle}</div>}
          </div>
          {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
        </figcaption>
      )}
      {legend && legend.length > 0 && (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3 text-caption text-[var(--text-secondary)]">
          {legend.map((k, i) => (
            <li key={i} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <svg width="14" height="6" aria-hidden>
                <line
                  x1="0"
                  y1="3"
                  x2="14"
                  y2="3"
                  stroke={k.color}
                  strokeWidth="2"
                  strokeDasharray={k.dashed ? '3 2' : undefined}
                  strokeLinecap="round"
                />
              </svg>
              {k.label}
            </li>
          ))}
        </ul>
      )}
      <StateBoundary
        loading={loading}
        error={error}
        onRetry={onRetry}
        compact
        skeleton={<Skeleton className="w-full" height={height} rounded="lg" />}
      >
        {empty ? (
          <ChartEmpty height={height} title={emptyTitle ?? t('ui.chart.noData')} body={emptyBody} />
        ) : (
          <div style={{ height }} className="w-full min-w-0 [&_.recharts-cartesian-axis-tick_text]:tabular-nums">
            <ResponsiveContainer width="100%" height="100%">
              {children}
            </ResponsiveContainer>
          </div>
        )}
      </StateBoundary>
      {footnote && <div className="mt-3 text-caption text-[var(--text-tertiary)]">{footnote}</div>}
    </figure>
  )
}

/**
 * The plot with nothing to draw: the same height, three faint gridlines over
 * a hairline baseline, and what is missing in one or two lines of text.
 */
export function ChartEmpty({ height, title, body }: { height: number; title: ReactNode; body?: ReactNode }) {
  return (
    <div
      role="status"
      data-chart-empty
      style={{ height }}
      className="relative flex w-full min-w-0 flex-col items-center justify-center border-b border-[var(--border-default)] px-6 text-center"
    >
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-8" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="block h-px w-full bg-[var(--chart-grid)]" />
        ))}
      </div>
      <p className="relative bg-[var(--bg-primary)] px-3 text-small font-medium text-[var(--text-primary)]">{title}</p>
      {body && (
        <p className="relative mt-1 max-w-[44ch] bg-[var(--bg-primary)] px-3 text-caption text-[var(--text-tertiary)]">
          {body}
        </p>
      )}
    </div>
  )
}

/* ── Theme props ───────────────────────────────────────────────────────── */

export interface TooltipOpts {
  unit?: string
  /** Format each value; default exact grouped number. */
  format?: (v: number) => string
  /** Format the header label (x value). */
  labelFormat?: (label: unknown) => ReactNode
}

export function useChartTheme() {
  const { i18n } = useTranslation()
  const f = useFmt()
  const zh = (i18n.language ?? '').startsWith('zh')
  return useMemo(() => {
    const tick = { fill: chartColors.axis, fontSize: zh ? 12 : 11 }
    return {
      margin: { top: 8, right: 16, bottom: 0, left: 0 },
      grid: { stroke: chartColors.grid, vertical: false, strokeDasharray: undefined as string | undefined },
      xAxis: { axisLine: { stroke: 'var(--border-default)' }, tickLine: false, tick, tickMargin: 8, minTickGap: 12 },
      yAxis: {
        axisLine: false,
        tickLine: false,
        tick,
        tickMargin: 6,
        width: 48,
        tickFormatter: (v: number) => f.compact(v),
      },
      series: {
        isAnimationActive: true,
        animationDuration: 400,
        animationEasing: 'ease-out' as const,
        strokeWidth: 2,
        dot: false,
        activeDot: { r: 4, strokeWidth: 2, stroke: 'var(--bg-primary)' },
      },
      bar: {
        radius: [2, 2, 0, 0] as [number, number, number, number],
        isAnimationActive: true,
        animationDuration: 400,
        animationEasing: 'ease-out' as const,
      },
      /**
       * Props for a `<LabelList>` on a bar: the value in the figure face,
       * small and grey. A bar with no value (zero, null) gets no label, so an
       * empty category never reads "0.0 tCO₂e".
       */
      valueLabel: (format: (v: number) => string = (v) => f.compact(v)) => ({
        formatter: (v: unknown) => {
          const n = typeof v === 'number' ? v : f.toNumber(v as string | null | undefined)
          return n == null || n === 0 ? '' : format(n).replace(/ /g, '\u00A0')
        },
        style: {
          fill: 'var(--text-secondary)',
          fontFamily: 'var(--font-figure)',
          fontSize: 12,
          fontVariantNumeric: 'tabular-nums lining-nums',
        },
      }),
      tooltip: (o: TooltipOpts = {}) => ({
        cursor: { stroke: 'var(--border-strong)', strokeDasharray: '3 3', fill: 'var(--bg-hover)' },
        content: (p: TooltipContentProps) => <ChartTooltip {...p} {...o} />,
        wrapperStyle: { outline: 'none' },
      }),
    }
  }, [zh, f])
}

interface TooltipContentProps {
  active?: boolean
  label?: unknown
  payload?: Array<{
    name?: ReactNode
    value?: number | string
    color?: string
    stroke?: string
    fill?: string
    dataKey?: unknown
  }>
}

export function ChartTooltip({ active, label, payload, unit, format, labelFormat }: TooltipContentProps & TooltipOpts) {
  const f = useFmt()
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="rounded-float border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-overlay px-3 py-2.5 min-w-[140px]">
      {label != null && label !== '' && (
        <div className="text-caption text-[var(--text-tertiary)] mb-1.5">
          {labelFormat ? labelFormat(label) : String(label)}
        </div>
      )}
      <ul className="space-y-1">
        {payload.map((p, i) => {
          const n = typeof p.value === 'number' ? p.value : f.toNumber(p.value)
          const color =
            p.color ?? p.stroke ?? (typeof p.fill === 'string' && !p.fill.startsWith('url(') ? p.fill : chartColors.s2)
          return (
            <li key={i} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-caption text-[var(--text-secondary)] min-w-0">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} aria-hidden />
                <span className="truncate">{p.name}</span>
              </span>
              <span className="font-figure text-body tabular-nums text-[var(--text-primary)] whitespace-nowrap">
                {n == null ? EMPTY : format ? format(n) : f.number(n)}
                {unit && (
                  <span className="ml-1 font-sans text-caption text-[var(--text-tertiary)]">{f.unit(unit)}</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** 8 % → 0 % vertical area fill under a line. Place inside the chart's <defs>. */
export function AreaGradient({ id, color, from = 0.08 }: { id: string; color: string; from?: number }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={color} stopOpacity={from} />
      <stop offset="100%" stopColor={color} stopOpacity={0} />
    </linearGradient>
  )
}

/** Props Recharts passes to a Line/Area `label` render function. */
export interface EndLabelProps {
  x?: number | string
  y?: number | string
  index?: number
}

/**
 * Direct end-of-series label for a Line/Area `label` prop: renders `name`
 * beside the last point only. Typed to Recharts' `ImplicitLabelType` function
 * form (must return an SVG element, never null) so callers need no casts.
 */
export function endLabel(
  name: string,
  color: string,
  lastIndex: number,
): (props: EndLabelProps) => ReactElement<SVGElement> {
  return function EndLabel(props: EndLabelProps) {
    if (props.index !== lastIndex || props.x == null || props.y == null) return <g />
    return (
      <text x={Number(props.x) + 8} y={Number(props.y)} dy={4} fill={color} fontSize={11} fontWeight={500}>
        {name}
      </text>
    )
  }
}
