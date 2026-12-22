/**
 * Persona home — pure view model. The server decides which blocks a session
 * may see; this module only orders them, picks the one thing to do next and
 * derives the deadline / completion figures. No React, so it is unit-tested
 * directly (src/test/unit/home-model.test.ts).
 */
import type { TFunction } from 'i18next'
import type { HomeDeadline, HomePersona, HomeResponse } from '../../../shared/home'
import type { Fmt } from '../../lib/fmt'
import { firstOpen } from '../../lib/routeAccess'
import { ageTone, waitingPhrase, type AgeTone } from '../../lib/waitingAge'
import { daysPhrase } from './blocks/dates'

/** Preview rows only colour a waiting age once it is late. */
const quietUnlessLate = (tone: AgeTone): Exclude<AgeTone, 'neutral'> | undefined =>
  tone === 'neutral' ? undefined : tone

export type BlockKey =
  | 'setup'
  | 'access'
  | 'signatures'
  | 'summary'
  | 'mine'
  | 'review'
  | 'approval'
  | 'progress'
  | 'overdue'
  | 'chapters'
  | 'auditor'
  | 'operator'

export const HOME_LAYOUT: Record<HomePersona, BlockKey[]> = {
  operator: ['operator'],
  admin: ['setup', 'access', 'approval', 'review', 'progress', 'overdue', 'summary', 'mine'],
  report_owner: ['progress', 'overdue', 'review', 'approval', 'chapters', 'summary', 'mine'],
  approver: ['approval', 'review', 'summary', 'progress', 'overdue', 'mine'],
  reviewer: ['review', 'approval', 'overdue', 'progress', 'mine'],
  contributor: ['mine', 'review', 'approval'],
  author: ['chapters', 'mine', 'summary'],
  board: ['signatures', 'summary', 'auditor'],
  auditor: ['auditor', 'summary'],
  viewer: ['summary', 'auditor'],
}

/** Blocks that take the full width of the grid. */
export const WIDE: ReadonlySet<BlockKey> = new Set([
  'progress',
  'mine',
  'signatures',
  'summary',
  'operator',
  'setup',
  'chapters',
])

/** Executives read big plain numbers and get a single action. */
export const EXECUTIVE: ReadonlySet<HomePersona> = new Set(['board', 'viewer'])

export function greetingKey(now = new Date()): 'morning' | 'afternoon' | 'evening' {
  const h = now.getHours()
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'
}

export function personaSub(t: TFunction, persona: HomePersona, data: HomeResponse | undefined): string {
  if (data?.mine && persona === 'contributor') {
    const c = data.mine.counts
    if (c.returned > 0) return t('home.persona.contributor.subReturned', { count: c.returned })
    return c.dueThisWeek > 0
      ? t('home.persona.contributor.subWeek', { count: c.dueThisWeek })
      : t('home.persona.contributor.sub')
  }
  if (persona === 'reviewer' && data?.review && data.review.count > 0)
    return t('home.persona.reviewer.subCount', { count: data.review.count })
  if (persona === 'approver' && data?.approval && data.approval.count > 0)
    return t('home.persona.approver.subCount', { count: data.approval.count })
  if (persona === 'board' && data?.signatures) {
    const n = data.signatures.filter((s) => !s.signedByMe).length
    if (n > 0) return t('home.persona.board.subCount', { count: n })
  }
  return t(`home.persona.${persona}.sub`)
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

/** The next deadline still ahead (or the most recent one if all have passed). */
export function nextDeadline(deadlines: HomeDeadline[]): HomeDeadline | null {
  const ahead = deadlines.filter((d) => d.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft)
  if (ahead.length) return ahead[0]
  return [...deadlines].sort((a, b) => b.daysLeft - a.daysLeft)[0] ?? null
}

/**
 * Pace: the share of the run-up to the deadline already used vs the share of
 * figures approved. The run-up starts on 1 January of the reporting year.
 */
export function pace(
  data: HomeResponse,
  c: Completion | null,
  d: HomeDeadline | null,
): { timeUsed: number; approved: number; behind: boolean } | null {
  if (!c || !d || !data.period) return null
  const start = Date.parse(`${data.period.year}-01-01T00:00:00Z`)
  const end = Date.parse(`${d.date}T00:00:00Z`)
  const now = Date.parse(data.generatedAt)
  if (!(end > start)) return null
  const timeUsed = Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100))
  const approved = (c.approved / c.total) * 100
  return { timeUsed, approved, behind: approved + 5 < timeUsed }
}

export interface NextAction {
  id: string
  tone: 'danger' | 'warning' | 'brand' | 'neutral'
  eyebrow: string
  title: string
  body?: string
  /** Reviewer's note or similar, quoted. */
  quote?: string
  meta: string[]
  cta: { to: string; label: string } | null
  /** Up to three more things of the same kind, so the card shows the shape of the work. */
  preview?: Array<{ id: string; primary: string; secondary?: string; trail?: string; tone?: 'danger' | 'warning' }>
}

/**
 * The single most useful next step for this persona, from the payload. Null
 * means nothing is waiting: the home shows a calm "all clear".
 */
export function nextAction(data: HomeResponse, can: (to: string) => boolean, t: TFunction, f: Fmt): NextAction | null {
  const p = data.persona
  const today = data.generatedAt.slice(0, 10)
  const days = (iso: string) =>
    Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)

  const signature = (data.signatures ?? []).find((s) => !s.signedByMe)
  const sign = (): NextAction | null =>
    signature
      ? {
          id: 'sign',
          tone: 'brand',
          eyebrow: t('home.next.eyebrow.sign'),
          title: t('home.signatures.version', { report: signature.reportTitle, version: signature.versionLabel }),
          body: t('home.next.signBody', { signed: signature.signed, required: signature.required }),
          meta: [t('home.signatures.frozen', { date: f.date(signature.frozenAt) })],
          cta: link(
            can,
            `/reports/${encodeURIComponent(signature.reportId)}?panel=signoff`,
            t('home.signatures.sign'),
            '/reports',
          ),
        }
      : null

  const mine = (): NextAction | null => {
    const items = data.mine?.items ?? []
    const it =
      items.find((i) => i.status === 'rejected') ??
      items.find((i) => i.overdue) ??
      items.find((i) => i.status === 'not_started' || i.status === 'in_progress')
    if (!it) return null
    const returned = it.status === 'rejected'
    return {
      id: returned ? 'fix' : 'fill',
      tone: returned || it.overdue ? 'danger' : 'brand',
      eyebrow: t(
        returned ? 'home.next.eyebrow.returned' : it.overdue ? 'home.next.eyebrow.overdue' : 'home.next.eyebrow.next',
      ),
      title: `${it.code} ${it.label}`,
      quote:
        returned && it.returnNote
          ? it.returnedBy
            ? t('components.returned.noteBy', { name: it.returnedBy, note: it.returnNote })
            : it.returnNote
          : undefined,
      meta: [
        it.entityName,
        it.dueDate
          ? `${t('home.mine.due', { date: f.date(it.dueDate, { style: 'short' }) })} · ${daysPhrase(t, days(it.dueDate))}`
          : t('home.mine.noDue'),
      ].filter((x): x is string => !!x),
      cta: link(can, `/my-tasks?open=${encodeURIComponent(it.id)}`, t(returned ? 'home.mine.fix' : 'home.mine.fill')),
      preview: items
        .filter((x) => x.id !== it.id && x.status !== 'approved' && x.status !== 'submitted' && x.status !== 'reviewed')
        .slice(0, 3)
        .map((x) => ({
          id: x.id,
          primary: `${x.code} ${x.label}`,
          secondary: x.entityName ?? undefined,
          trail: x.dueDate ? daysPhrase(t, days(x.dueDate)) : t('home.mine.noDue'),
          tone: x.status === 'rejected' || x.overdue ? ('danger' as const) : undefined,
        })),
    }
  }

  const queue = (stage: 'review' | 'approval'): NextAction | null => {
    const q = stage === 'review' ? data.review : data.approval
    if (!q || q.count === 0) return null
    const oldest = q.items[0] as (typeof q.items)[number] | undefined
    return {
      id: stage,
      tone: q.ageBuckets.over7d > 0 ? 'warning' : 'brand',
      eyebrow: t(`home.next.eyebrow.${stage}`),
      title: t(`home.next.${stage}Title`, { count: q.count }),
      body: oldest
        ? t('home.next.oldest', { item: `${oldest.code} ${oldest.label}`, entity: oldest.entityName ?? '—' })
        : undefined,
      meta: [
        q.ageBuckets.over7d > 0
          ? t('home.next.overWeek', { count: q.ageBuckets.over7d })
          : t('home.queue.sub', { count: q.count }),
      ],
      cta: link(can, stage === 'review' ? '/workflow/review' : '/workflow/approval', t(`home.queue.${stage}.open`)),
      preview: q.items.slice(0, 3).map((x) => ({
        id: x.id,
        primary: `${x.code} ${x.label}`,
        secondary: [x.entityName, x.assigneeName].filter(Boolean).join(' · ') || undefined,
        trail: x.ageHours != null ? waitingPhrase(t, x.ageHours) : undefined,
        tone: quietUnlessLate(ageTone(x.ageHours)),
      })),
    }
  }

  const setup = (): NextAction | null => {
    const s = data.setup
    if (!s || s.kickoffAt) return null
    return {
      id: 'setup',
      tone: 'brand',
      eyebrow: t('home.next.eyebrow.setup'),
      title: s.readyForKickoff
        ? t('home.next.kickoffTitle')
        : t('home.next.setupTitle', { done: s.completed, total: s.total }),
      body: t(s.readyForKickoff ? 'home.next.kickoffBody' : 'home.next.setupBody'),
      meta: [t('home.setup.progress', { done: s.completed, total: s.total })],
      cta: link(can, '/setup', t(s.readyForKickoff ? 'home.setup.kickoff' : 'home.setup.continue')),
    }
  }

  const chase = (): NextAction | null => {
    const owners = data.progress?.overdueByOwner ?? []
    if (!owners.length) return null
    const items = owners.reduce((n, o) => n + o.count, 0)
    return {
      id: 'chase',
      tone: 'warning',
      eyebrow: t('home.next.eyebrow.overdue'),
      title: t('home.next.chaseTitle', { count: owners.length }),
      body: t('home.next.chaseBody', { count: items }),
      meta: [],
      cta: { to: '#home-overdue', label: t('home.next.chaseCta') },
      preview: [...owners]
        .sort((a, b) => b.count - a.count)
        .slice(0, 3)
        .map((o) => ({
          id: o.email,
          primary: o.name,
          secondary: t('home.overdue.oldest', { date: f.date(o.oldestDue, { style: 'short' }) }),
          trail: t('home.overdue.items', { count: o.count }),
          tone: 'danger' as const,
        })),
    }
  }

  const chapter = (): NextAction | null => {
    const list = data.chapters ?? []
    const c =
      list.find((x) => x.status === 'returned') ??
      list.find((x) => x.role === 'reviewer' && x.status === 'in_review') ??
      list.find((x) => x.status !== 'final' && x.status !== 'in_review')
    if (!c) return null
    return {
      id: 'chapter',
      tone: c.status === 'returned' || c.overdue ? 'danger' : 'brand',
      eyebrow: t(c.status === 'returned' ? 'home.next.eyebrow.returned' : 'home.next.eyebrow.chapter'),
      title: `${c.number} ${c.title}`,
      quote: c.returnNote ?? undefined,
      meta: [
        c.reportTitle,
        c.dueDate ? t('home.mine.due', { date: f.date(c.dueDate, { style: 'short' }) }) : t('home.mine.noDue'),
      ],
      cta: link(
        can,
        `/reports/${encodeURIComponent(c.reportId)}?section=${encodeURIComponent(c.id)}`,
        t(c.role === 'reviewer' ? 'home.chapters.review' : 'home.chapters.write'),
        '/reports',
      ),
    }
  }

  const assurance = (): NextAction | null => {
    const a = data.auditor
    if (!a) return null
    const v = a.published[0] as (typeof a.published)[number] | undefined
    return {
      id: 'assurance',
      tone: 'neutral',
      eyebrow: t('home.next.eyebrow.assurance'),
      title: v
        ? t('home.next.verifyTitle', { framework: v.frameworkId.toUpperCase(), version: v.version })
        : t('home.auditor.open'),
      body: t('home.next.assuranceBody', { with: a.approvedWithEvidence, total: a.approved }),
      meta: [],
      cta: link(can, '/reports/auditor', t('home.auditor.open')),
    }
  }

  const order: Record<HomePersona, Array<() => NextAction | null>> = {
    operator: [],
    admin: [setup, () => queue('approval'), () => queue('review'), chase, mine],
    report_owner: [chase, () => queue('review'), () => queue('approval'), chapter, mine],
    approver: [() => queue('approval'), () => queue('review'), mine],
    reviewer: [() => queue('review'), () => queue('approval'), mine],
    contributor: [mine, () => queue('review'), () => queue('approval')],
    author: [chapter, mine],
    board: [sign],
    auditor: [assurance],
    viewer: [],
  }
  for (const pick of order[p]) {
    const a = pick()
    if (a && (a.cta || a.id === 'chase')) return a
  }
  return null
}

function link(
  can: (to: string) => boolean,
  to: string,
  label: string,
  fallback?: string,
): { to: string; label: string } | null {
  const target = firstOpen(can, to, fallback)
  return target ? { to: target, label } : null
}
