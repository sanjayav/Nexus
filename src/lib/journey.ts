import type { QuestionAssignment } from './api/assignments'
import type { OrgEntity, OrgMember } from './api/org'
import type { HomeResponse } from '../../shared/home'
import { resolvePermissions, hasPermission } from './rbac'
import type { User } from './session/AuthContext'

/* ── The cycle spine: the ONE model of where the reporting cycle stands ────
 *
 *   Plan → Collect → Review → Write → Sign → Publish
 *
 * Built from the persona-home payload (GET /api/dashboard/home), which the
 * server scopes to the session, so the shell's spine and the home's
 * next-action card (features/home/model.ts, whose actions name their stage
 * with `SpineStageKey`) read the same facts. Pure: no React, no requests.
 */

export type SpineStageKey = 'plan' | 'collect' | 'review' | 'write' | 'sign' | 'publish'

export const SPINE_STAGES: readonly SpineStageKey[] = ['plan', 'collect', 'review', 'write', 'sign', 'publish']

/** Where a stage opens, most specific first; the shell links to the first the session may open. */
export const SPINE_ROUTES: Record<SpineStageKey, readonly string[]> = {
  plan: ['/setup', '/admin/assignments', '/admin/periods'],
  collect: ['/my-tasks', '/data/spreadsheet'],
  review: ['/workflow/review', '/workflow/approval', '/workflow'],
  write: ['/reports', '/reports/library'],
  sign: ['/workflow/signatures', '/reports'],
  publish: ['/reports'],
}

export interface Completion {
  total: number
  approved: number
  inReview: number
  open: number
  overdue: number
  mineOnly: boolean
}

/**
 * Where the year's figures stand, from the widest view this session has:
 * the organisation summary, else the progress heat-map (the caller's units),
 * else the caller's own items.
 */
export function completion(data: HomeResponse): Completion | null {
  const s = data.summary?.assignments
  if (s && s.total > 0)
    return {
      total: s.total,
      approved: s.approved,
      inReview: s.inReview,
      open: s.open,
      overdue: s.overdue,
      mineOnly: false,
    }
  const rows = data.progress?.byFramework ?? []
  if (rows.length > 0) {
    const sum = (k: keyof (typeof rows)[number]['counts']) => rows.reduce((n, r) => n + r.counts[k], 0)
    const total = rows.reduce((n, r) => n + r.total, 0)
    if (total > 0) {
      const approved = sum('approved')
      const inReview = sum('submitted') + sum('reviewed')
      return {
        total,
        approved,
        inReview,
        open: total - approved - inReview,
        overdue: rows.reduce((n, r) => n + r.overdue, 0),
        mineOnly: false,
      }
    }
  }
  const m = data.mine?.counts
  if (m && m.total > 0)
    return {
      total: m.total,
      approved: m.approved,
      inReview: m.awaitingReview,
      open: m.open,
      overdue: m.overdue,
      mineOnly: true,
    }
  return null
}

export interface SpineStage {
  key: SpineStageKey
  /** `current` is the first stage not finished; everything after it is `upcoming`. */
  state: 'done' | 'current' | 'upcoming'
  /** Progress inside the stage, when the payload has figures for it. */
  done: number | null
  total: number | null
  /** The stage of this user's own next action ("your turn"). */
  yours: boolean
}

export interface Spine {
  stages: SpineStage[]
  /** The stage the cycle is in; null once the report is published. */
  current: SpineStageKey | null
  /** Whose figures the stages count: the organisation's, or only this user's items. */
  scope: 'org' | 'mine'
  /** Label and year of the open reporting period, when there is one. */
  period: { label: string; year: number } | null
}

const SIGNED_OFF = new Set(['locked', 'published'])
const WRITTEN = new Set(['pending_signoff', 'locked', 'published'])

/**
 * The spine for a session. `yours` is the stage of the user's next action
 * (features/home/model.ts `nextAction().stage`), or null when nothing waits.
 * A stage counts as done only on evidence in the payload; later stages can
 * never be "done" while an earlier one is open.
 */
export function cycleSpine(data: HomeResponse | undefined, yours: SpineStageKey | null = null): Spine {
  const c = data ? completion(data) : null
  const report = data?.summary?.report ?? null
  const setup = data?.setup
  const sections = report?.sections
  const signatures = report?.signatures

  const facts: Record<SpineStageKey, { done: boolean; n: number | null; of: number | null }> = {
    plan: {
      done: setup ? !!setup.kickoffAt : !!c,
      n: setup ? setup.completed : null,
      of: setup ? setup.total : null,
    },
    collect: { done: !!c && c.open === 0, n: c ? c.total - c.open : null, of: c ? c.total : null },
    review: { done: !!c && c.approved === c.total, n: c ? c.approved : null, of: c ? c.total : null },
    write: {
      done:
        !!report &&
        (WRITTEN.has(report.state) || (!!sections && sections.total > 0 && sections.final === sections.total)),
      n: sections && sections.total > 0 ? sections.final : null,
      of: sections && sections.total > 0 ? sections.total : null,
    },
    sign: {
      done:
        !!report &&
        (SIGNED_OFF.has(report.state) ||
          (!!signatures && signatures.required > 0 && signatures.signed >= signatures.required)),
      n: signatures && signatures.required > 0 ? signatures.signed : null,
      of: signatures && signatures.required > 0 ? signatures.required : null,
    },
    publish: { done: report?.state === 'published', n: null, of: null },
  }

  // A published report closes every stage before it, whatever the counts say.
  const published = facts.publish.done
  const stages: SpineStage[] = []
  let current: SpineStageKey | null = null
  for (const key of SPINE_STAGES) {
    const f = facts[key]
    const done = published || (current === null && f.done)
    if (!done && current === null) current = key
    stages.push({
      key,
      state: done ? 'done' : current === key ? 'current' : 'upcoming',
      done: f.n,
      total: f.of,
      yours: !published && yours === key,
    })
  }

  return {
    stages,
    current,
    scope: c?.mineOnly ? 'mine' : 'org',
    period: data?.period ? { label: data.period.label, year: data.period.year } : null,
  }
}

/** Organisation data the My Tasks lead reads for set-up suggestions. */
export interface PipelineInput {
  entities: OrgEntity[]
  members: OrgMember[]
  assignments: QuestionAssignment[]
}

/* ── My Tasks lead: what to do next in the user's own task list ────────────
 *
 * Ranks the caller's assignments (returned, then overdue, then by deadline),
 * the same order the server uses for the home payload's `mine` block, and
 * falls back to the queues and cycle steps the caller's permissions own.
 * Every action names its stage on the cycle spine above.
 *
 * Truthfulness: callers pass `null` for data that is still loading and must
 * render loading/error themselves. `nextAction` only ever says "cleared" when
 * the user HAS assignments and none of them need anything; a user with no
 * assignments gets 'unassigned' (never "all done").
 */

type AssignmentLike = Pick<QuestionAssignment, 'id' | 'status' | 'due_date'> & {
  is_overdue?: boolean
  last_updated?: string
}

const OPEN_STATUSES = new Set(['not_started', 'in_progress', 'rejected'])
const DAY_MS = 24 * 60 * 60 * 1000

export function isOpenAssignment(a: { status: string }): boolean {
  return OPEN_STATUSES.has(a.status)
}

/** Overdue = past due and not yet through submission. */
export function isAssignmentOverdue(
  a: { is_overdue?: boolean; due_date: string | null; status: string },
  now = Date.now(),
): boolean {
  if (a.is_overdue) return true
  if (!a.due_date) return false
  if (a.status === 'approved' || a.status === 'reviewed' || a.status === 'submitted') return false
  // Due dates are calendar days: an item due today is "due today", not overdue.
  const d = daysUntil(a.due_date, now)
  return d != null && d < 0
}

/**
 * Calendar date ('YYYY-MM-DD') of an instant in a time zone — the browser's own
 * zone by default; pass the organisation's ('Asia/Shanghai') to pin it.
 */
export function calendarDate(at: number | Date, timeZone?: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

const dayNumber = (ymd: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd)
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS : null
}

/**
 * Whole calendar days from today to a due date: 0 = due today, negative =
 * overdue, null when undated. Deadlines are calendar days, so this is
 * date-only arithmetic in one time zone — never an instant difference (which
 * shifts a day east of Greenwich, e.g. in UTC+8). A full timestamp is first
 * reduced to its calendar date in the same zone.
 */
export function daysUntil(
  due: string | null | undefined,
  now: number | Date = Date.now(),
  timeZone?: string,
): number | null {
  if (!due) return null
  const dueDay = /^\d{4}-\d{2}-\d{2}$/.test(due.trim()) ? due.trim() : calendarDate(new Date(due), timeZone)
  const d = dayNumber(dueDay)
  const today = dayNumber(calendarDate(now, timeZone))
  return d == null || today == null || Number.isNaN(d) ? null : d - today
}

/**
 * Rank open assignments, most urgent first:
 *   1. sent back for revision (someone is waiting on the fix)
 *   2. most overdue
 *   3. closest upcoming deadline
 *   4. undated, in-progress before not-started
 */
export function rankOpenAssignments<T extends AssignmentLike>(assignments: T[], now = Date.now()): T[] {
  const open = assignments.filter(isOpenAssignment)
  const score = (a: T) => {
    const d = daysUntil(a.due_date, now)
    const returned = a.status === 'rejected' ? -100000 : 0
    if (d != null) return returned + d
    return returned + (a.status === 'in_progress' ? 9000 : 9999)
  }
  return [...open].sort((x, y) => score(x) - score(y))
}

export type NextActionKind =
  | 'fix' // a submission was sent back to me
  | 'answer' // I have an open disclosure to fill
  | 'review' // submissions wait for my review
  | 'approve' // reviewed items wait for my approval
  | 'publish' // everything approved, I can publish
  | 'assign' // org is set up, nothing assigned yet (admin / SO)
  | 'onboard' // org tree incomplete (admin)
  | 'waiting' // all mine submitted, waiting on others
  | 'cleared' // all mine approved
  | 'unassigned' // nothing assigned to me (and nothing else for me to do)

export interface NextActionInput {
  /** My assignments, already filtered to the active framework. */
  mine: QuestionAssignment[]
  /** Org-wide assignments for the active framework (queue counts). Optional. */
  all?: QuestionAssignment[] | null
  /** Org data for set-up stages. Optional. */
  org?: PipelineInput | null
  /** The cycle's report is already published (home payload `summary.report.state`): nothing left to publish. */
  published?: boolean
  now?: number
}

export interface NextAction {
  kind: NextActionKind
  /** The single assignment to work on (fix / answer). */
  assignment: QuestionAssignment | null
  stage: SpineStageKey
  /** Where the primary action goes. Answer/fix open the task inline in My Tasks. */
  route: string
  /** Open = not started + in progress + sent back (mine). */
  openCount: number
  overdueCount: number
  returnedCount: number
  /** Mine that are submitted/reviewed (waiting on others). */
  waitingCount: number
  approvedCount: number
  /** Org queue counts, only when the user holds the permission (else 0). */
  reviewCount: number
  approvalCount: number
  canReview: boolean
  canApprove: boolean
  /** Days overdue for the chosen assignment (0 when not overdue). */
  overdueDays: number
}

/** Route that opens one task inline inside My Tasks (keeps Work context). */
export function taskRoute(a: { id: string }): string {
  return `/my-tasks?open=${encodeURIComponent(a.id)}`
}

export function nextAction(user: User | null, input: NextActionInput): NextAction {
  const now = input.now ?? Date.now()
  const perms = resolvePermissions(user)
  const canReview = hasPermission(perms, 'workflow.review')
  const canApprove = hasPermission(perms, 'workflow.approve')
  const mine = input.mine
  const all = input.all ?? []

  const ranked = rankOpenAssignments(mine, now)
  const returned = mine.filter((a) => a.status === 'rejected')
  const overdue = mine.filter((a) => isOpenAssignment(a) && isAssignmentOverdue(a, now))
  const waiting = mine.filter((a) => a.status === 'submitted' || a.status === 'reviewed')
  const approved = mine.filter((a) => a.status === 'approved')
  const reviewCount = canReview ? all.filter((a) => a.status === 'submitted').length : 0
  const approvalCount = canApprove ? all.filter((a) => a.status === 'reviewed').length : 0

  const base = {
    openCount: ranked.length,
    overdueCount: overdue.length,
    returnedCount: returned.length,
    waitingCount: waiting.length,
    approvedCount: approved.length,
    reviewCount,
    approvalCount,
    canReview,
    canApprove,
  }
  const make = (
    kind: NextActionKind,
    stage: SpineStageKey,
    route: string,
    assignment: QuestionAssignment | null = null,
  ): NextAction => {
    const d = assignment ? daysUntil(assignment.due_date, now) : null
    return {
      kind,
      stage,
      route,
      assignment,
      overdueDays: d != null && d < 0 && assignment && isAssignmentOverdue(assignment, now) ? -d : 0,
      ...base,
    }
  }

  const top = ranked.at(0) ?? null
  // 1. Returned work and overdue work of my own come first.
  if (top && (top.status === 'rejected' || isAssignmentOverdue(top, now))) {
    return make(top.status === 'rejected' ? 'fix' : 'answer', 'collect', taskRoute(top), top)
  }
  // 2. Queues that are blocked on me.
  if (reviewCount > 0) return make('review', 'review', '/workflow/review')
  if (approvalCount > 0) return make('approve', 'review', '/workflow/approval')
  // 3. My remaining open work.
  if (top) return make('answer', 'collect', taskRoute(top), top)

  // 4. Cycle steps this user owns: finish the organisation, hand out work, publish.
  if (input.org) {
    const { entities, members, assignments } = input.org
    const onboarded =
      entities.some((e) => e.type === 'group') &&
      entities.some((e) => e.type === 'plant' || e.type === 'office') &&
      members.length > 0
    if (!onboarded) {
      if (hasPermission(perms, 'admin.org')) return make('onboard', 'plan', '/setup')
    } else if (assignments.length === 0) {
      if (hasPermission(perms, 'admin.assignments')) return make('assign', 'plan', '/admin/assignments')
    } else if (
      !input.published &&
      hasPermission(perms, 'reports.publish') &&
      assignments.every((a) => a.status === 'approved')
    ) {
      return make('publish', 'publish', '/reports')
    }
  }

  // 5. Nothing to act on: say exactly why.
  if (mine.length === 0) return make('unassigned', 'collect', '/my-tasks')
  if (waiting.length > 0) return make('waiting', 'review', '/my-tasks')
  return make('cleared', 'publish', '/my-tasks')
}
