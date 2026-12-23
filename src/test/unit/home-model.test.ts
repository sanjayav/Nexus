/**
 * Persona home view model (src/features/home/model.ts): completion source
 * order, next deadline, pace against the deadline, and the per-persona choice
 * of the one thing to do next. A stub `t` echoes keys so the choice is
 * asserted on ids and links, not on copy.
 */
import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import {
  QUEUE_ROWS,
  blockListedByLead,
  completion,
  greetingKey,
  nextAction,
  nextDeadline,
  pace,
} from '../../features/home/model'
import { fmt } from '../../lib/fmt'
import type { HomeItem, HomeResponse, HomeQueue } from '../../../shared/home'

const t = ((key: string) => key) as unknown as TFunction
const all = () => true

function base(over: Partial<HomeResponse> = {}): HomeResponse {
  return {
    persona: 'contributor',
    generatedAt: '2026-07-02T08:00:00.000Z',
    locale: 'en',
    period: {
      id: 'p1',
      label: '2026',
      year: 2026,
      frameworkId: 'gri',
      status: 'active',
      submissionDeadline: '2026-12-31',
      daysLeft: 182,
    },
    deadlines: [],
    unreadNotifications: 0,
    ...over,
  }
}

function item(over: Partial<HomeItem> = {}): HomeItem {
  return {
    id: 'a1',
    frameworkId: 'gri',
    code: '305-1',
    label: 'Scope 1',
    entityName: 'Plant A',
    status: 'in_progress',
    dueDate: '2026-07-10',
    overdue: false,
    returnNote: null,
    returnedBy: null,
    assigneeName: 'Maya',
    ageHours: null,
    evidenceCount: 0,
    ...over,
  }
}

const queue = (stage: 'review' | 'approval', count: number): HomeQueue => ({
  stage,
  count,
  excludedOwn: 0,
  ageBuckets: { under2d: count, d2to7: 0, over7d: 0 },
  items: Array.from({ length: count }, (_, i) =>
    item({ id: `${stage}${i}`, status: stage === 'review' ? 'submitted' : 'reviewed', ageHours: 4 }),
  ),
})

describe('home model', () => {
  it('greets by the local hour', () => {
    expect(greetingKey(new Date(2026, 0, 1, 9))).toBe('morning')
    expect(greetingKey(new Date(2026, 0, 1, 14))).toBe('afternoon')
    expect(greetingKey(new Date(2026, 0, 1, 20))).toBe('evening')
  })

  it('completion prefers the organisation summary, then the heat-map, then my own items', () => {
    const mine = {
      counts: { open: 2, returned: 0, overdue: 1, dueThisWeek: 0, awaitingReview: 1, approved: 1, total: 4 },
      items: [],
    }
    expect(completion(base({ mine }))).toMatchObject({ total: 4, approved: 1, mineOnly: true })
    const heat = base({
      mine,
      progress: {
        orgWide: false,
        byEntity: [],
        overdueByOwner: [],
        byFramework: [
          {
            key: 'gri',
            label: 'gri',
            total: 10,
            overdue: 2,
            counts: { not_started: 2, in_progress: 1, rejected: 0, submitted: 2, reviewed: 1, approved: 4 },
          },
        ],
      },
    })
    expect(completion(heat)).toEqual({ total: 10, approved: 4, inReview: 3, open: 3, overdue: 2, mineOnly: false })
    const org = {
      ...heat,
      summary: {
        year: 2026,
        assignments: { total: 20, approved: 15, inReview: 3, open: 2, overdue: 0 },
        report: null,
        lastPublished: null,
      },
    }
    expect(completion(org)).toMatchObject({ total: 20, approved: 15, mineOnly: false })
    expect(completion(base())).toBeNull()
  })

  it('next deadline is the nearest ahead, else the most recent passed', () => {
    const d = (daysLeft: number, kind: 'internal' | 'exchange' = 'internal') => ({
      kind,
      title: null,
      date: '2026-12-31',
      daysLeft,
    })
    expect(nextDeadline([d(40), d(3, 'exchange'), d(-2)])?.daysLeft).toBe(3)
    expect(nextDeadline([d(-9), d(-2)])?.daysLeft).toBe(-2)
    expect(nextDeadline([])).toBeNull()
  })

  it('pace flags a cycle behind when approvals trail the time used by more than five points', () => {
    const data = base()
    const deadline = { kind: 'internal' as const, title: null, date: '2026-12-31', daysLeft: 182 }
    const half = { total: 10, approved: 5, inReview: 0, open: 5, overdue: 0, mineOnly: false }
    const p = pace(data, half, deadline)!
    expect(p.timeUsed).toBeGreaterThan(49)
    expect(p.timeUsed).toBeLessThan(51)
    expect(p.behind).toBe(false)
    expect(pace(data, { ...half, approved: 3 }, deadline)!.behind).toBe(true)
    expect(pace({ ...data, period: null }, half, deadline)).toBeNull()
  })

  it('contributor: a returned item comes before overdue and open work', () => {
    const data = base({
      mine: {
        counts: { open: 3, returned: 1, overdue: 1, dueThisWeek: 0, awaitingReview: 0, approved: 0, total: 3 },
        items: [
          item({ id: 'o1', overdue: true }),
          item({ id: 'r1', status: 'rejected', returnNote: 'Missing invoice' }),
          item({ id: 'n1', status: 'not_started' }),
        ],
      },
    })
    const a = nextAction(data, all, t, fmt)!
    expect(a.id).toBe('fix')
    expect(a.tone).toBe('danger')
    expect(a.quote).toBe('Missing invoice')
    expect(a.cta?.to).toBe('/my-tasks?open=r1')
    // The rest of the user's items are listed by the "My to-dos" block, not repeated here.
    expect(a.preview).toBeUndefined()
  })

  it('approver: approvals before reviews; nothing waiting means all clear', () => {
    const approver = base({ persona: 'approver', approval: queue('approval', 2), review: queue('review', 3) })
    expect(nextAction(approver, all, t, fmt)).toMatchObject({ id: 'approval', cta: { to: '/workflow/approval' } })
    expect(
      nextAction(
        base({ persona: 'approver', approval: queue('approval', 0), review: queue('review', 0) }),
        all,
        t,
        fmt,
      ),
    ).toBeNull()
  })

  it('a queue is listed once: its rows sit under the action and its block is named as listed', () => {
    const q = { ...queue('review', 7), excludedOwn: 2, ageBuckets: { under2d: 6, d2to7: 0, over7d: 1 } }
    const a = nextAction(base({ persona: 'reviewer', review: q }), all, t, fmt)
    expect(a?.preview?.map((r) => r.id)).toEqual(q.items.slice(0, QUEUE_ROWS).map((i) => i.id))
    // The status line carries what the rows cannot: the late count, the rest, the four-eyes note.
    expect(a?.eyebrow).toBe('home.next.overWeek')
    expect(a?.meta).toEqual(['home.next.moreWaiting', 'home.queue.excludedOwn'])
    expect(a?.body).toBeUndefined()
    expect(blockListedByLead(a)).toBe('review')

    const calm = nextAction(base({ persona: 'approver', approval: queue('approval', 2) }), all, t, fmt)
    expect(calm).toMatchObject({ eyebrow: 'home.next.oldestFirst', meta: [] })
    expect(blockListedByLead(calm)).toBe('approval')

    // Any other step lists nothing from a queue, so every block stays.
    const mine = {
      counts: { open: 1, returned: 0, overdue: 0, dueThisWeek: 1, awaitingReview: 0, approved: 0, total: 1 },
      items: [item()],
    }
    expect(blockListedByLead(nextAction(base({ mine }), all, t, fmt))).toBeNull()
    expect(blockListedByLead(null)).toBeNull()
  })

  it('auditor: the row is titled by what is ready, never by its own button', () => {
    const auditor = { approved: 12, approvedWithEvidence: 9, published: [], assuranceOpen: 0 }
    const a = nextAction(base({ persona: 'auditor', auditor }), all, t, fmt)
    expect(a).toMatchObject({ id: 'assurance', title: 'home.next.assuranceTitle', cta: { label: 'home.auditor.open' } })
    expect(a?.title).not.toBe(a?.cta?.label)
  })

  it('report owner is sent to chase overdue owners first, by scrolling to the list', () => {
    const data = base({
      persona: 'report_owner',
      review: queue('review', 1),
      progress: {
        orgWide: true,
        byFramework: [],
        byEntity: [],
        overdueByOwner: [
          {
            userId: 'u1',
            email: 'a@x.test',
            name: 'Ann',
            count: 3,
            oldestDue: '2026-06-01',
            assignmentIds: ['x'],
            lastChasedAt: null,
          },
        ],
      },
    })
    expect(nextAction(data, all, t, fmt)).toMatchObject({ id: 'chase', cta: { to: '#home-overdue' } })
  })

  it('never points at a page the session cannot open', () => {
    const data = base({ persona: 'reviewer', review: queue('review', 2) })
    expect(nextAction(data, () => false, t, fmt)).toBeNull()
  })

  it('board: the unsigned version is the action; signed ones are skipped', () => {
    const sig = {
      reportId: 'r1',
      reportTitle: '2026',
      versionId: 'v1',
      versionLabel: 'v1',
      contentHash: 'sha256:x',
      frozenAt: '2026-07-01T00:00:00Z',
      signed: 1,
      required: 2,
    }
    expect(
      nextAction(base({ persona: 'board', signatures: [{ ...sig, signedByMe: false }] }), all, t, fmt),
    ).toMatchObject({ id: 'sign', cta: { to: '/reports/r1?panel=signoff' } })
    expect(nextAction(base({ persona: 'board', signatures: [{ ...sig, signedByMe: true }] }), all, t, fmt)).toBeNull()
  })
})

describe('next action stage (shared with the shell’s cycle spine)', () => {
  it('names the spine stage of every kind of step', () => {
    const mine = {
      counts: { open: 1, returned: 0, overdue: 0, dueThisWeek: 1, awaitingReview: 0, approved: 0, total: 1 },
      items: [item()],
    }
    expect(nextAction(base({ mine }), all, t, fmt)?.stage).toBe('collect')
    expect(nextAction(base({ persona: 'reviewer', review: queue('review', 2) }), all, t, fmt)?.stage).toBe('review')
    expect(nextAction(base({ persona: 'approver', approval: queue('approval', 1) }), all, t, fmt)?.stage).toBe('review')
    expect(
      nextAction(
        base({
          persona: 'admin',
          setup: { completed: 1, total: 7, readyForKickoff: false, kickoffAt: null, steps: [] },
        }),
        all,
        t,
        fmt,
      )?.stage,
    ).toBe('plan')
  })
})
