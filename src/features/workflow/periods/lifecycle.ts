import type { ReportingPeriod } from '../../../lib/api/org'
import { getFramework } from '../../../lib/frameworks'
import { daysUntil as calendarDaysUntil } from '../../../lib/journey'
import type { PillTone } from '../../../ui'

/**
 * Reporting-period lifecycle: setup → active → locked → published → archived.
 * Locked periods are immutable for assignment edits; published periods can
 * never be edited, only restated.
 */
export type PeriodStatus = ReportingPeriod['status']

export const LIFECYCLE: readonly PeriodStatus[] = ['setup', 'active', 'locked', 'published', 'archived']

export const STATUS_TONE: Record<PeriodStatus, { tone: PillTone; dot?: boolean }> = {
  setup: { tone: 'neutral' },
  active: { tone: 'success', dot: true },
  locked: { tone: 'warning' },
  published: { tone: 'brand' },
  archived: { tone: 'neutral' },
}

/** The one forward transition each stage allows (archived is terminal). */
export const NEXT_STATUS: Record<PeriodStatus, PeriodStatus | null> = {
  setup: 'active',
  active: 'locked',
  locked: 'published',
  published: 'archived',
  archived: null,
}

/** Action label key (periods.actions.*) for moving into a status. */
export const ACTION_KEY: Record<PeriodStatus, string> = {
  setup: 'start',
  active: 'start',
  locked: 'lock',
  published: 'publish',
  archived: 'archive',
}

/** When a stage was reached, if the record says so. */
export function reachedAt(p: ReportingPeriod, status: PeriodStatus): string | null {
  switch (status) {
    case 'setup':
      return p.created_at
    case 'active':
      return p.start_date
    case 'locked':
      return p.locked_at
    case 'published':
      return p.published_at
    case 'archived':
      return null
  }
}

const RANK: Record<PeriodStatus, number> = { active: 0, locked: 1, setup: 2, published: 3, archived: 4 }

/**
 * Order for the page: the cycle people are working in first (active, then
 * locked, then setup), finished cycles after; newest year first within a stage.
 */
export function sortPeriods(periods: ReportingPeriod[]): ReportingPeriod[] {
  return [...periods].sort(
    (a, b) => RANK[a.status] - RANK[b.status] || b.year - a.year || a.label.localeCompare(b.label),
  )
}

/** The lead period: the first non-archived cycle in page order, if any. */
export function leadPeriod(periods: ReportingPeriod[]): ReportingPeriod | null {
  return sortPeriods(periods).find((p) => p.status !== 'archived') ?? null
}

/** Whole days from today (local) to an ISO date; negative when past. */
export function daysUntil(iso: string | null | undefined, now: Date = new Date()): number | null {
  return calendarDaysUntil(iso ? iso.slice(0, 10) : null, now)
}

/** Short framework code for display ('CSRD E1', 'GRI'). */
export function frameworkCode(id: string): string {
  return getFramework(id)?.code ?? id.toUpperCase()
}
