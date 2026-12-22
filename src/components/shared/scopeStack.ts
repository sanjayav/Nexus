import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { chartColors, type LegendKey } from '../../ui/ChartFrame'

/**
 * Stacked-by-scope bar preset for ChartFrame charts: one ordinal series per
 * GHG scope (Scope 1 darkest → Scope 3 lightest), the matching legend, and
 * the segment styling every scope stack shares (hairline gap between
 * segments, one stack id). Recharts needs <Bar> as direct children, so the
 * chart maps the series itself:
 *
 *   const stack = useScopeStack()
 *   <ChartFrame legend={stack.legend} …>
 *     <BarChart data={rows}>
 *       {stack.series.map((s, i) => (
 *         <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} {...stack.segment}
 *              radius={i === stack.series.length - 1 ? [4, 4, 0, 0] : undefined} />
 *       ))}
 *     </BarChart>
 *   </ChartFrame>
 *
 * Rows carry the scope values under `s1`, `s2`, `s3`.
 */
export const SCOPE_KEYS = ['s1', 's2', 's3'] as const
export type ScopeKey = (typeof SCOPE_KEYS)[number]

export interface ScopeSeries {
  key: ScopeKey
  label: string
  color: string
}

export interface ScopeStack {
  series: ScopeSeries[]
  legend: LegendKey[]
  /** Spread on each scope <Bar>. */
  segment: { stackId: string; stroke: string; strokeWidth: number }
}

export function useScopeStack(stackId = 'scope'): ScopeStack {
  const { t } = useTranslation()
  return useMemo(() => {
    const series = SCOPE_KEYS.map((key) => ({ key, label: t(`components.scopes.${key}`), color: chartColors[key] }))
    return {
      series,
      legend: series.map((s) => ({ label: s.label, color: s.color })),
      segment: { stackId, stroke: 'var(--bg-primary)', strokeWidth: 1 },
    }
    // `t` changes identity on a language switch, so labels follow the UI language.
  }, [t, stackId])
}
