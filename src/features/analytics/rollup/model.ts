/**
 * Group consolidation helpers (pure, unit-tested). The roll-up itself
 * (plant → subsidiary by equity → group) lives in lib/rollup.
 */
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { OrgEntity } from '../../../lib/api/org'
import { groupCumulativeFor, type RollupNode } from '../../../lib/rollup'

/** Scope 1 / 2 / 3 absolute-emissions questions (GRI 305-1/2/3, or line items naming the scope). */
export function scopeQuestions(qs: NexusQuestionnaireItem[]): Array<NexusQuestionnaireItem | undefined> {
  return [1, 2, 3].map(
    (n) =>
      qs.find((q) => q.gri_code.split(' ')[0] === `305-${n}`) ??
      qs.find(
        (q) =>
          new RegExp(`\\bscope\\s*${n}\\b`, 'i').test(q.line_item) && !/intensity|target|reduction/i.test(q.line_item),
      ),
  )
}

export interface ScopeTotal {
  scope: 1 | 2 | 3
  qid: string
  value: number
  has: boolean
  unit: string | null
  approved: number
  total: number
}

/** Equity-weighted group totals for each scope question that exists in the framework. */
export function scopeTotals(
  qs: NexusQuestionnaireItem[],
  entities: OrgEntity[],
  assignments: QuestionAssignment[],
): ScopeTotal[] {
  const out: ScopeTotal[] = []
  scopeQuestions(qs).forEach((q, i) => {
    if (!q) return
    const r = groupCumulativeFor(q.id, entities, assignments)
    out.push({
      scope: (i + 1) as 1 | 2 | 3,
      qid: q.id,
      value: r.value ?? 0,
      has: r.value != null,
      unit: r.unit ?? q.unit,
      approved: r.approved,
      total: r.total,
    })
  })
  return out
}

/** Code, English or Chinese wording, case-insensitive. */
export function filterQuestions(qs: NexusQuestionnaireItem[], query: string): NexusQuestionnaireItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return qs
  return qs.filter(
    (x) =>
      x.gri_code.toLowerCase().includes(q) ||
      x.line_item.toLowerCase().includes(q) ||
      (x.line_item_zh ?? '').toLowerCase().includes(q),
  )
}

/** The first disclosure anyone has been assigned, else the first in the tree. */
export function defaultQuestion(qs: NexusQuestionnaireItem[], assignments: QuestionAssignment[]): string | null {
  const withData = qs.find((q) => assignments.some((a) => a.questionId === q.id))
  return withData?.id ?? qs.at(0)?.id ?? null
}

/** Every entity id in a roll-up (to open the whole tree). */
export function allIds(node: RollupNode): Set<string> {
  const ids = new Set<string>()
  const walk = (n: RollupNode) => {
    ids.add(n.entity.id)
    n.children.forEach(walk)
  }
  walk(node)
  return ids
}

/** A node's consolidated value as a share of the group (0–100), when both are known. */
export function shareOf(node: RollupNode, root: RollupNode): number | null {
  return node.cumulative != null && root.cumulative ? (node.cumulative / root.cumulative) * 100 : null
}

export const isFullyApproved = (n: RollupNode | null) => !!n && n.assigned > 0 && n.approved === n.assigned
