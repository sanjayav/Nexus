import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { YearValue } from './targetGap'

/**
 * Yearly Scope 1/2/3 actuals for target tracking, from approved GRI
 * 305-1/2/3 assignment values for the current reporting year.
 *
 * Nothing is invented: years without approved data stay absent. (A
 * multi-year server history needs an API view; see README §14.)
 */
export interface ScopeYear {
  year: number
  scope1: number
  scope2: number
  scope3: number
}

/** NUMERIC values can arrive as strings from the API. */
const toNumber = (v: unknown): number => (v == null || v === '' ? Number.NaN : Number(v))

export function approvedScopeTotals(assignments: QuestionAssignment[]) {
  const sum = (prefix: string) =>
    assignments.reduce((s, a) => {
      const v = toNumber(a.value)
      return a.status === 'approved' && a.gri_code.startsWith(prefix) && Number.isFinite(v) ? s + v : s
    }, 0)
  return { scope1: sum('305-1'), scope2: sum('305-2'), scope3: sum('305-3') }
}

export function actualsFor(history: ScopeYear[], scopes: Array<1 | 2 | 3>): YearValue[] {
  return history
    .map((h) => ({
      year: h.year,
      value:
        (scopes.includes(1) ? h.scope1 : 0) + (scopes.includes(2) ? h.scope2 : 0) + (scopes.includes(3) ? h.scope3 : 0),
    }))
    .filter((v) => v.value > 0)
}

export default function useEmissionsActuals(
  assignments: QuestionAssignment[] | null,
  currentYear = new Date().getFullYear(),
) {
  const history: ScopeYear[] = []
  if (assignments) {
    const cur = approvedScopeTotals(assignments)
    if (cur.scope1 + cur.scope2 + cur.scope3 > 0) history.push({ year: currentYear, ...cur })
  }
  return { history }
}
