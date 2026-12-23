/**
 * The cycle spine (src/lib/journey.ts `cycleSpine`): Plan → Collect → Review →
 * Write → Sign → Publish, read from the persona-home payload. One model for
 * the shell and the home's next-action card.
 */
import { describe, expect, it } from 'vitest'
import type { HomeReportStatus, HomeResponse } from '../../../shared/home'
import { SPINE_STAGES, cycleSpine } from '../../lib/journey'

function home(over: Partial<HomeResponse> = {}): HomeResponse {
  return {
    persona: 'admin',
    generatedAt: '2026-07-02T08:00:00.000Z',
    locale: 'en',
    period: {
      id: 'p1',
      label: 'FY2026',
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

const counts = (total: number, approved: number, inReview: number) => ({
  year: 2026,
  assignments: { total, approved, inReview, open: total - approved - inReview, overdue: 0 },
  report: null as HomeReportStatus | null,
  lastPublished: null,
})

const report = (over: Partial<HomeReportStatus>): HomeReportStatus => ({
  reportId: 'r1',
  title: 'Sustainability report 2026',
  state: 'drafting',
  sections: { total: 10, final: 4, inReview: 1, returned: 0, stale: 0 },
  signatures: null,
  ...over,
})

const states = (data: HomeResponse | undefined) => cycleSpine(data).stages.map((s) => s.state)

describe('cycleSpine', () => {
  it('always has the six stages in order', () => {
    expect(cycleSpine(undefined).stages.map((s) => s.key)).toEqual([...SPINE_STAGES])
    expect(SPINE_STAGES).toEqual(['plan', 'collect', 'review', 'write', 'sign', 'publish'])
  })

  it('starts at Plan before the payload arrives or while setup is not kicked off', () => {
    expect(states(undefined)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])
    const s = cycleSpine(
      home({ setup: { completed: 3, total: 7, readyForKickoff: false, kickoffAt: null, steps: [] } }),
    )
    expect(s.current).toBe('plan')
    expect(s.stages[0]).toMatchObject({ state: 'current', done: 3, total: 7 })
  })

  it('is in Collect while items are open, with the share that has left Collect', () => {
    const s = cycleSpine(home({ summary: counts(60, 30, 12) }))
    expect(s.current).toBe('collect')
    expect(s.scope).toBe('org')
    expect(s.stages[1]).toMatchObject({ state: 'current', done: 42, total: 60 })
    expect(s.stages[2]).toMatchObject({ state: 'upcoming', done: 30, total: 60 })
  })

  it('moves to Review once nothing is open, and to Write once everything is approved', () => {
    expect(cycleSpine(home({ summary: counts(60, 40, 20) })).current).toBe('review')
    expect(cycleSpine(home({ summary: { ...counts(60, 60, 0), report: report({}) } })).current).toBe('write')
  })

  it('never marks a later stage done while an earlier one is open', () => {
    // Every section is final, but figures are still being collected.
    const data = home({
      summary: {
        ...counts(60, 10, 0),
        report: report({ sections: { total: 10, final: 10, inReview: 0, returned: 0, stale: 0 } }),
      },
    })
    expect(states(data)).toEqual(['done', 'current', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])
  })

  it('follows the report through sign-off', () => {
    const approved = counts(60, 60, 0)
    const pending = home({
      summary: { ...approved, report: report({ state: 'pending_signoff', signatures: { required: 3, signed: 1 } }) },
    })
    const s = cycleSpine(pending)
    expect(s.current).toBe('sign')
    expect(s.stages[4]).toMatchObject({ state: 'current', done: 1, total: 3 })
    const locked = home({ summary: { ...approved, report: report({ state: 'locked' }) } })
    expect(cycleSpine(locked).current).toBe('publish')
  })

  it('a published report closes the whole cycle (publish is not hard-coded open)', () => {
    const s = cycleSpine(home({ summary: { ...counts(60, 58, 2), report: report({ state: 'published' }) } }), 'review')
    expect(s.current).toBeNull()
    expect(s.stages.every((x) => x.state === 'done')).toBe(true)
    expect(s.stages.some((x) => x.yours)).toBe(false)
  })

  it('marks the stage of the user’s own next step', () => {
    const s = cycleSpine(home({ summary: counts(60, 30, 12) }), 'review')
    expect(s.stages.filter((x) => x.yours).map((x) => x.key)).toEqual(['review'])
  })

  it('counts only the caller’s items when that is all the payload holds', () => {
    const s = cycleSpine(
      home({
        persona: 'contributor',
        mine: {
          counts: { open: 2, returned: 0, overdue: 0, dueThisWeek: 1, awaitingReview: 1, approved: 3, total: 6 },
          items: [],
        },
      }),
    )
    expect(s.scope).toBe('mine')
    expect(s.current).toBe('collect')
    expect(s.stages[1]).toMatchObject({ done: 4, total: 6 })
    expect(s.period).toEqual({ label: 'FY2026', year: 2026 })
  })
})
