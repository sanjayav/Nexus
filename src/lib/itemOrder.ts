/**
 * Report order for disclosure codes and questionnaire items.
 *
 * Codes sort numerically segment by segment — "2-2" before "2-10",
 * "E1-5" before "E1-10", "305-1" before "305-10" — which plain string order
 * gets wrong. Used wherever a list of disclosures is shown in code order
 * (disclosure editor, report data sources).
 */
const codeCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Numeric-aware comparison of two disclosure codes (Array#sort comparator). */
export function compareCodes(a: string, b: string): number {
  return codeCollator.compare(a, b)
}

export interface OrderableItem {
  section: string
  subsection: string
  gri_code?: string | null
}

/** Short code per subsection: the disclosure code when there is one, else the subsection's opening characters. */
export function subsectionCode(item: OrderableItem): string {
  if (item.gri_code) return item.gri_code
  return item.subsection.slice(0, 6)
}

/**
 * Report order: sections keep the order they arrive in; within a section,
 * disclosures sort by code numerically (2-2 before 2-10). Stable, so the
 * lines of one disclosure keep their questionnaire order.
 */
export function orderItems<T extends OrderableItem>(items: readonly T[]): T[] {
  const sectionRank = new Map<string, number>()
  for (const item of items) if (!sectionRank.has(item.section)) sectionRank.set(item.section, sectionRank.size)
  return [...items].sort(
    (a, b) =>
      (sectionRank.get(a.section) ?? 0) - (sectionRank.get(b.section) ?? 0) ||
      compareCodes(subsectionCode(a), subsectionCode(b)),
  )
}
