import type { OrgTarget } from '../api'

/**
 * Target-gap maths shared by Analytics and Climate Targets (pure, tested).
 *
 * Pathway: straight line from the baseline value in the baseline year to the
 * target value in the target year. Actuals: real yearly totals (only the
 * scopes the target covers). The gap is measured at the latest actual year.
 */
export interface YearValue {
  year: number
  value: number
}

export interface GapRow {
  year: number
  pathway: number
  /** Actual total for the year, null when none recorded. */
  actual: number | null
  /** [pathway, max(pathway, actual)] across the span of recorded actuals — the risk band (zero-width where on track). */
  band: [number, number] | null
}

export interface TargetGap {
  target: OrgTarget
  baseline: number
  targetValue: number
  rows: GapRow[]
  /** Latest year with an actual (null when there are no actuals beyond the baseline). */
  latestYear: number | null
  latest: number | null
  /** Expected value on the pathway at `latestYear`. */
  expected: number | null
  /** latest − expected; positive = above (behind) the pathway. */
  gap: number | null
  /** Required average annual abatement from the latest actual to the target. */
  requiredAnnual: number | null
  yearsRemaining: number
  onTrack: boolean | null
}

/** Which scopes a stored `scope_coverage` label covers ("Scope 1+2", "Scope 3 only", …). */
export function scopesCovered(coverage: string | null | undefined): Array<1 | 2 | 3> {
  const digits = (coverage ?? '').match(/[123]/g) ?? []
  const out = new Set(digits.map((d) => Number(d) as 1 | 2 | 3))
  return out.size ? [...out].sort((a, b) => a - b) : [1, 2, 3]
}

/** Finite number or the fallback (stored NUMERIC columns can be strings or null). */
const finite = (v: unknown, fallback: number): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

export function computeTargetGap(target: OrgTarget, actuals: YearValue[], now = new Date().getFullYear()): TargetGap {
  const baseline = finite(target.baseline_value, 0)
  const pct = finite(target.target_reduction_pct, 0)
  const by = finite(target.baseline_year, now)
  const ty = Math.max(finite(target.target_year, by + 1), by + 1)
  const targetValue = baseline * (1 - pct / 100)
  const span = ty - by
  const pathwayAt = (y: number) => baseline - (baseline - targetValue) * ((y - by) / span)

  const byYear = new Map<number, number>()
  for (const a of actuals) {
    if (Number.isFinite(a.value) && a.year >= by && a.year <= ty) byYear.set(a.year, a.value)
  }
  if (!byYear.has(by) && baseline > 0) byYear.set(by, baseline)

  // Known actual years, ascending — the band follows the actual line between
  // them (linear, as drawn) and is clamped to the pathway where actuals sit below.
  const known = [...byYear.keys()].sort((a, b) => a - b)
  const interp = (y: number): number | null => {
    const exact = byYear.get(y)
    if (exact !== undefined) return exact
    const lo = known.filter((k) => k < y).at(-1)
    const hi = known.find((k) => k > y)
    if (lo === undefined || hi === undefined) return null
    const a = byYear.get(lo) ?? 0
    const b = byYear.get(hi) ?? 0
    return a + (b - a) * ((y - lo) / (hi - lo))
  }
  const rows: GapRow[] = []
  for (let y = by; y <= ty; y++) {
    const p = pathwayAt(y)
    const ai = interp(y)
    rows.push({
      year: y,
      pathway: p,
      actual: byYear.get(y) ?? null,
      band: ai != null && known.length > 1 ? [p, Math.max(p, ai)] : null,
    })
  }

  const latestYear = known.filter((y) => y > by).at(-1) ?? null
  const latest = latestYear != null ? (byYear.get(latestYear) ?? null) : null
  const expected = latestYear != null ? pathwayAt(latestYear) : null
  const gap = latest != null && expected != null ? latest - expected : null
  const yearsRemaining = Math.max(0, ty - Math.max(latestYear ?? now, now))
  const requiredAnnual =
    latest != null && latestYear != null
      ? ty - latestYear > 0
        ? Math.max(0, (latest - targetValue) / (ty - latestYear))
        : 0
      : null

  return {
    target,
    baseline,
    targetValue,
    rows,
    latestYear,
    latest,
    expected,
    gap,
    requiredAnnual,
    yearsRemaining,
    onTrack: gap == null ? null : gap <= 0,
  }
}
