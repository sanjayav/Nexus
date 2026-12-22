import { itemLabel } from '../../../lib/itemLabel'
import type { QuestionAssignment } from '../api'

export type EvidenceView = 'attached' | 'missing'

/** Statuses at which a value has left the contributor and needs its evidence. */
const SUBMITTED: ReadonlySet<QuestionAssignment['status']> = new Set(['submitted', 'reviewed', 'approved'])

export const fileCount = (a: Pick<QuestionAssignment, 'evidence_ids'>): number => a.evidence_ids?.length ?? 0

export interface EvidenceStats {
  files: number
  /** Disclosures with at least one file. */
  disclosures: number
  /** Submitted, reviewed or approved values. */
  submitted: number
  /** …of which have no file attached. */
  missing: number
  /** Share of submitted values with evidence, 0–100 (null when nothing is submitted). */
  coverage: number | null
}

export function evidenceStats(rows: readonly QuestionAssignment[]): EvidenceStats {
  let files = 0
  let disclosures = 0
  let submitted = 0
  let missing = 0
  for (const a of rows) {
    const n = fileCount(a)
    files += n
    if (n > 0) disclosures += 1
    if (SUBMITTED.has(a.status)) {
      submitted += 1
      if (n === 0) missing += 1
    }
  }
  return {
    files,
    disclosures,
    submitted,
    missing,
    coverage: submitted === 0 ? null : Math.round(((submitted - missing) / submitted) * 100),
  }
}

/** Rows for a view, searched by code or wording, newest change first. */
export function evidenceRows(
  rows: readonly QuestionAssignment[],
  view: EvidenceView,
  search: string,
  language: string,
): QuestionAssignment[] {
  const q = search.trim().toLowerCase()
  return rows
    .filter((a) => (view === 'attached' ? fileCount(a) > 0 : SUBMITTED.has(a.status) && fileCount(a) === 0))
    .filter(
      (a) =>
        !q ||
        a.gri_code.toLowerCase().includes(q) ||
        itemLabel(a, language).toLowerCase().includes(q) ||
        a.line_item.toLowerCase().includes(q),
    )
    .sort((a, b) => (b.last_updated ?? '').localeCompare(a.last_updated ?? ''))
}
