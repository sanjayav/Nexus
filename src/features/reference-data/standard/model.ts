import type { DisclosureStandard } from '../api'

export type Cadence = NonNullable<DisclosureStandard['cadence']>
export const CADENCES: Cadence[] = ['daily', 'monthly', 'quarterly', 'annual']

/** Which rows the catalogue shows: everything, or one kind of gap. */
export type GapFilter = 'all' | 'definition' | 'method' | 'owner'

export interface StandardFilters {
  search: string
  cadence: Cadence | 'all'
  gap: GapFilter
}

export const DEFAULT_STANDARD_FILTERS: StandardFilters = { search: '', cadence: 'all', gap: 'all' }

export const rowKey = (r: DisclosureStandard) => `${r.gri_code}|${r.line_item}`

export const hasChain = (r: DisclosureStandard) => Boolean(r.data_owner_role && r.reviewer_role && r.approver_role)

export function sectionOf(r: DisclosureStandard, zh: boolean): string {
  return (zh && r.section_zh) || r.section || ''
}

export function filterStandard(rows: DisclosureStandard[], f: StandardFilters, zh: boolean): DisclosureStandard[] {
  const q = f.search.trim().toLowerCase()
  return rows.filter((r) => {
    if (f.cadence !== 'all' && r.cadence !== f.cadence) return false
    if (f.gap === 'definition' && r.definition) return false
    if (f.gap === 'method' && r.calc_method) return false
    if (f.gap === 'owner' && hasChain(r)) return false
    if (!q) return true
    return [r.gri_code, r.line_item, r.line_item_zh ?? '', r.definition ?? '', sectionOf(r, zh)].some((s) =>
      s.toLowerCase().includes(q),
    )
  })
}

export function groupBySection(
  rows: DisclosureStandard[],
  zh: boolean,
): Array<{ section: string; rows: DisclosureStandard[] }> {
  const m = new Map<string, DisclosureStandard[]>()
  for (const r of rows) {
    const k = sectionOf(r, zh)
    const list = m.get(k)
    if (list) list.push(r)
    else m.set(k, [r])
  }
  return [...m.entries()].map(([section, list]) => ({ section, rows: list }))
}

export function standardStats(rows: DisclosureStandard[]) {
  return {
    total: rows.length,
    withDefinition: rows.filter((r) => r.definition).length,
    withMethod: rows.filter((r) => r.calc_method).length,
    withChain: rows.filter(hasChain).length,
  }
}
