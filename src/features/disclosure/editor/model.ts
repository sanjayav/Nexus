/**
 * Disclosure editor — pure derivations from the questionnaire tree and the
 * caller's assignments (no React, no I/O; unit-tested in
 * src/test/unit/disclosure-model.test.ts).
 */
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { subsectionCode } from '../../../lib/itemOrder'

/** Statuses that count a cell as complete (submitted or further). */
export const DONE: ReadonlyArray<QuestionAssignment['status']> = ['approved', 'reviewed', 'submitted']

export type DisclosureWorkflowStatus = 'draft' | 'in_review' | 'published'

export interface DisclosureTreeSubsection {
  /** Stable id — `${section}::${subsection}`. */
  id: string
  section: string
  /** Subsection label (e.g. "E1-6 Gross GHG Emissions"). */
  label: string
  /** The framework's own Chinese names, when it has them. */
  sectionZh?: string | null
  labelZh?: string | null
  /** Short code shown in the row (e.g. "E1-6"). */
  code: string
  total: number
  /** Cells with a submitted, reviewed or approved value. */
  completed: number
}

export interface Breakdown {
  approved: number
  inReview: number
  drafted: number
}

/** Summary of the subsection in view (or the whole framework), shown in the rail when no cell is selected. */
export interface RailSectionSummary {
  scope: 'framework' | 'subsection'
  section: string
  subsection: string
  sectionZh?: string | null
  subsectionZh?: string | null
  total: number
  approved: number
  inReview: number
  drafted: number
  notStarted: number
  owners: string[]
  /** First cell that still needs a value. */
  nextOpenId: string | null
}

export const subsectionIdOf = (item: Pick<NexusQuestionnaireItem, 'section' | 'subsection'>) =>
  `${item.section}::${item.subsection}`

/** The most recently updated assignment per questionnaire item, limited to one framework. */
export function indexAssignments(
  assignments: QuestionAssignment[],
  frameworkId: string,
): Map<string, QuestionAssignment> {
  const m = new Map<string, QuestionAssignment>()
  for (const a of assignments) {
    if (a.framework_id !== frameworkId) continue
    const existing = m.get(a.questionId)
    if (!existing || (a.last_updated && existing.last_updated && a.last_updated > existing.last_updated))
      m.set(a.questionId, a)
  }
  return m
}

export function buildSubsections(
  items: NexusQuestionnaireItem[],
  byItem: Map<string, QuestionAssignment>,
): DisclosureTreeSubsection[] {
  const map = new Map<string, DisclosureTreeSubsection>()
  for (const item of items) {
    const id = subsectionIdOf(item)
    const row = map.get(id) ?? {
      id,
      section: item.section,
      label: item.subsection,
      sectionZh: item.section_zh,
      labelZh: item.subsection_zh,
      code: subsectionCode(item),
      total: 0,
      completed: 0,
    }
    row.total += 1
    const a = byItem.get(item.id)
    if (a && DONE.includes(a.status)) row.completed += 1
    map.set(id, row)
  }
  return Array.from(map.values())
}

export function buildBreakdown(items: NexusQuestionnaireItem[], byItem: Map<string, QuestionAssignment>): Breakdown {
  const b: Breakdown = { approved: 0, inReview: 0, drafted: 0 }
  for (const item of items) {
    const s = byItem.get(item.id)?.status
    if (s === 'approved') b.approved += 1
    else if (s === 'submitted' || s === 'reviewed') b.inReview += 1
    else if (s === 'in_progress' || s === 'rejected') b.drafted += 1
  }
  return b
}

export function workflowStatusOf(completed: number, total: number): DisclosureWorkflowStatus {
  if (total === 0) return 'draft'
  if (completed >= total) return 'published'
  if (completed > 0) return 'in_review'
  return 'draft'
}

export function buildSummary(
  items: NexusQuestionnaireItem[],
  byItem: Map<string, QuestionAssignment>,
  subsectionId: string | null,
): RailSectionSummary | null {
  const inScope = subsectionId ? items.filter((i) => subsectionIdOf(i) === subsectionId) : items
  if (inScope.length === 0) return null
  const first = inScope[0]
  const s: RailSectionSummary = {
    scope: subsectionId ? 'subsection' : 'framework',
    section: subsectionId ? first.section : '',
    subsection: subsectionId ? first.subsection : '',
    sectionZh: subsectionId ? first.section_zh : null,
    subsectionZh: subsectionId ? first.subsection_zh : null,
    total: inScope.length,
    approved: 0,
    inReview: 0,
    drafted: 0,
    notStarted: 0,
    owners: [],
    nextOpenId: null,
  }
  const owners = new Set<string>()
  for (const it of inScope) {
    const a = byItem.get(it.id)
    if (a?.assigneeName) owners.add(a.assigneeName)
    const st = a?.status ?? 'not_started'
    if (st === 'approved') s.approved += 1
    else if (st === 'submitted' || st === 'reviewed') s.inReview += 1
    else if (st === 'in_progress' || st === 'rejected') s.drafted += 1
    else s.notStarted += 1
    if (!s.nextOpenId && a?.value == null && !DONE.includes(st)) s.nextOpenId = it.id
  }
  s.owners = Array.from(owners)
  return s
}

/**
 * Resolve a deep link from the content index (`?code=…&line=…`) to a cell:
 * exact code + line first, then the first cell with that code.
 */
export function resolveCell(items: NexusQuestionnaireItem[], code: string, line?: string | null): string | null {
  if (line) {
    const exact = items.find((i) => i.gri_code === code && i.line_item === line)
    if (exact) return exact.id
  }
  return items.find((i) => i.gri_code === code)?.id ?? null
}

/** Status the reviewer/approver decision moves an assignment to. */
export function nextStatusFor(
  action: 'pass' | 'return',
  a: Pick<QuestionAssignment, 'status' | 'canReview'>,
): QuestionAssignment['status'] {
  if (action === 'return') return 'rejected'
  return a.status === 'submitted' && a.canReview ? 'reviewed' : 'approved'
}
