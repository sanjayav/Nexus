/**
 * Analytics overview — pure computations over live org data. Every figure on
 * /analytics comes from here, so each can be tested without a browser.
 */
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { OrgEntity } from '../../../lib/api/org'
import type { Topic } from '../materiality/api'

export type Hist = Array<{ year: number; value: number; source_report: string }>
export type VarianceFlag = 'ok' | 'watch' | 'warn' | 'no-baseline'
export type ScoreTone = 'success' | 'warning' | 'danger'

/** ≥ 85 strong, ≥ 65 improving, otherwise needs work. */
export const scoreTone = (n: number): ScoreTone => (n >= 85 ? 'success' : n >= 65 ? 'warning' : 'danger')

const DAY = 86_400_000
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const isNumericApproved = (a: QuestionAssignment) =>
  a.status === 'approved' && a.response_type !== 'narrative' && num(a.value) != null
/** Most recent historical value. Postgres `numeric` arrives as a string, so coerce. */
const latestOf = (hist: Hist | undefined): { year: number; value: number } | null => {
  const rows = (hist ?? [])
    .map((h) => ({ year: h.year, value: num(h.value) }))
    .filter((h): h is { year: number; value: number } => h.value != null)
    .sort((x, y) => y.year - x.year)
  return rows[0] ?? null
}

/** Approved numeric assignments — the ones that have a year-on-year comparison. */
export function comparableAssignments(assignments: QuestionAssignment[]): QuestionAssignment[] {
  return assignments.filter(isNumericApproved)
}

export interface DqiComponent {
  key: 'completeness' | 'timeliness' | 'evidence' | 'rework' | 'variance'
  value: number
  weight: number
  hintVars: Record<string, number>
}
export interface Dqi {
  composite: number
  components: DqiComponent[]
  counts: { total: number; approved: number; rejected: number }
}

/**
 * Data quality index (0–100): completeness 35 %, timeliness 15 %, evidence
 * 20 %, rework 15 %, year-on-year stability 15 %.
 */
export function computeDqi(assignments: QuestionAssignment[], hist: Map<string, Hist>): Dqi | null {
  if (assignments.length === 0) return null
  const total = assignments.length
  const approved = assignments.filter((a) => a.status === 'approved').length
  const rejected = assignments.filter((a) => a.status === 'rejected').length
  const numeric = assignments.filter((a) => a.response_type !== 'narrative')
  const withEvidence = numeric.filter((a) => (a.evidence_ids?.length ?? 0) > 0).length
  const needsEvidence = numeric.filter(
    (a) => a.status === 'submitted' || a.status === 'reviewed' || a.status === 'approved',
  ).length
  const dueEligible = assignments.filter((a) => a.due_date).length
  const onTime = assignments.filter(
    (a) =>
      a.due_date &&
      a.status === 'approved' &&
      a.last_updated &&
      new Date(a.last_updated).getTime() <= new Date(a.due_date).getTime(),
  ).length
  const comparable = comparableAssignments(assignments)
  const variancePass = comparable.filter((a) => {
    const latest = latestOf(hist.get(a.questionId))
    if (!latest || latest.value === 0) return true
    return Math.abs((((num(a.value) ?? 0) - latest.value) / latest.value) * 100) <= 20
  }).length

  const completeness = (approved / total) * 100
  const timeliness = dueEligible === 0 ? 100 : (onTime / dueEligible) * 100
  const evidence = needsEvidence === 0 ? 100 : (Math.min(withEvidence, needsEvidence) / needsEvidence) * 100
  const rework = Math.max(0, 100 - (rejected / total) * 100)
  const variance = comparable.length === 0 ? 100 : (variancePass / comparable.length) * 100
  const composite = Math.round(
    completeness * 0.35 + timeliness * 0.15 + evidence * 0.2 + rework * 0.15 + variance * 0.15,
  )
  return {
    composite,
    components: [
      { key: 'completeness', value: Math.round(completeness), weight: 35, hintVars: { approved, total } },
      { key: 'timeliness', value: Math.round(timeliness), weight: 15, hintVars: { onTime, dueEligible } },
      { key: 'evidence', value: Math.round(evidence), weight: 20, hintVars: { withEvidence, needsEvidence } },
      { key: 'rework', value: Math.round(rework), weight: 15, hintVars: { rejected } },
      {
        key: 'variance',
        value: Math.round(variance),
        weight: 15,
        hintVars: { variancePass, approvedNum: comparable.length },
      },
    ],
    counts: { total, approved, rejected },
  }
}

export interface VarianceRow {
  assignment: QuestionAssignment
  value: number
  priorYear: number | null
  priorValue: number | null
  delta: number | null
  flag: VarianceFlag
}

/** Year-on-year change per approved figure, largest movement first. > ±20 % warns, > ±5 % is watched. */
export function computeVariance(assignments: QuestionAssignment[], hist: Map<string, Hist>): VarianceRow[] {
  return comparableAssignments(assignments)
    .map((a) => {
      const value = num(a.value) ?? 0
      const latest = latestOf(hist.get(a.questionId))
      const delta = latest && latest.value !== 0 ? ((value - latest.value) / Math.abs(latest.value)) * 100 : null
      const abs = Math.abs(delta ?? 0)
      const flag: VarianceFlag = delta == null ? 'no-baseline' : abs > 20 ? 'warn' : abs > 5 ? 'watch' : 'ok'
      return { assignment: a, value, priorYear: latest?.year ?? null, priorValue: latest?.value ?? null, delta, flag }
    })
    .sort((x, y) => Math.abs(y.delta ?? 0) - Math.abs(x.delta ?? 0))
}

export interface PlantScore {
  plant: OrgEntity
  total: number
  approved: number
  rejected: number
  overdue: number
  avgDays: number | null
  completion: number
  score: number
}

const isSite = (e: OrgEntity) => e.type === 'plant' || e.type === 'office'

/** Per-site score: 60 % completion, 20 % free of rework, 20 % on time. */
export function computePlantScores(
  entities: OrgEntity[],
  assignments: QuestionAssignment[],
  now = Date.now(),
): PlantScore[] {
  return entities
    .filter(isSite)
    .map((plant) => {
      const mine = assignments.filter((a) => a.entityId === plant.id)
      const total = mine.length
      const approved = mine.filter((a) => a.status === 'approved').length
      const rejected = mine.filter((a) => a.status === 'rejected').length
      const overdue = mine.filter(
        (a) => a.due_date && a.status !== 'approved' && new Date(a.due_date).getTime() < now,
      ).length
      const spans = mine.flatMap((a) =>
        a.status === 'approved' && a.last_updated && a.assigned_at
          ? [(new Date(a.last_updated).getTime() - new Date(a.assigned_at).getTime()) / DAY]
          : [],
      )
      const avgDays = spans.length > 0 ? spans.reduce((s, n) => s + n, 0) / spans.length : null
      const completion = total === 0 ? 0 : Math.round((approved / total) * 100)
      const score =
        total === 0
          ? 0
          : Math.round(
              completion * 0.6 + Math.max(0, 20 - (rejected / total) * 100) + Math.max(0, 20 - (overdue / total) * 100),
            )
      return { plant, total, approved, rejected, overdue, avgDays, completion, score }
    })
    .filter((r) => r.total > 0)
    .sort((x, y) => y.score - x.score)
}

export interface CoverageRow {
  topic: Topic
  total: number
  covered: number
  approved: number
  coveragePct: number
  approvedPct: number
}

/** For each material topic: how many of its linked disclosures are assigned and approved. */
export function computeCoverage(
  topics: Topic[],
  assignments: QuestionAssignment[],
  frameworkId: string,
): CoverageRow[] {
  const assigned = new Set(assignments.map((a) => a.gri_code.split(' ')[0]))
  return topics
    .filter((tp) => tp.framework_id === frameworkId && tp.dma_status === 'material')
    .map((topic) => {
      const codes = topic.linked_gri_codes ?? []
      const covered = codes.filter((c) => assigned.has(c)).length
      const approved = codes.filter((c) =>
        assignments.some((a) => a.gri_code.startsWith(c) && a.status === 'approved'),
      ).length
      const pct = (n: number) => (codes.length === 0 ? 0 : Math.round((n / codes.length) * 100))
      return { topic, total: codes.length, covered, approved, coveragePct: pct(covered), approvedPct: pct(approved) }
    })
    .sort((x, y) => x.approvedPct - y.approvedPct)
}

export interface ScopeSplitRow {
  label: string
  s1: number
  s2: number
  s3: number
  total: number
}

/** Approved Scope 1/2/3 (GRI 305-1/2/3) per site, largest first. */
export function computeScopeSplit(entities: OrgEntity[], assignments: QuestionAssignment[]): ScopeSplitRow[] {
  return entities
    .filter(isSite)
    .map((p) => {
      const roll = (prefix: string) =>
        assignments
          .filter((a) => a.entityId === p.id && a.status === 'approved' && a.gri_code.startsWith(prefix))
          .reduce((s, a) => s + (num(a.value) ?? 0), 0)
      const s1 = roll('305-1'),
        s2 = roll('305-2'),
        s3 = roll('305-3')
      return { label: p.name, s1, s2, s3, total: s1 + s2 + s3 }
    })
    .filter((r) => r.total > 0)
    .sort((x, y) => y.total - x.total)
}
