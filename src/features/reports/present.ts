/**
 * Presentation helpers shared by the report screens: status tones, how a
 * citation chip reads, and a human sentence for every gate that refused.
 */
import type { TFunction } from 'i18next'
import type { PillTone } from '../../ui'
import type { GateFailure, ReportState, SectionStatus } from '../../../shared/reports/lifecycle'
import { formatCitedValue, pendingPlaceholder } from '../../../shared/reports/format'
import type { ChipView } from './editorModel'
import { isApiError } from '../../lib/http/client'
import { gateFailures, type CitationDto } from './api'

/** The report lifecycle in order. From `pending_signoff` on, the content is frozen behind a hash. */
export const LIFECYCLE: readonly ReportState[] = ['drafting', 'in_review', 'pending_signoff', 'locked', 'published']

export const lifecycleIndex = (s: ReportState) => LIFECYCLE.indexOf(s)

/** Content can no longer change: a hashed candidate or a locked/published version exists. */
export const isFrozen = (s: ReportState) => lifecycleIndex(s) >= lifecycleIndex('pending_signoff')

export const REPORT_STATE_TONE: Record<ReportState, PillTone> = {
  drafting: 'neutral',
  in_review: 'info',
  pending_signoff: 'warning',
  locked: 'success',
  published: 'brand',
}

export const SECTION_TONE: Record<SectionStatus, PillTone> = {
  not_started: 'neutral',
  drafting: 'info',
  in_review: 'warning',
  returned: 'danger',
  final: 'success',
}

export function chipView(c: CitationDto | undefined, language: 'zh' | 'en', t: TFunction): ChipView {
  if (!c) return { text: '?', tone: 'stale', title: t('reports.chip.missing') }
  const pinned = c.value != null ? formatCitedValue(c.value, c.unit, language) : null
  switch (c.status) {
    case 'ok':
      return {
        text: pinned ?? pendingPlaceholder(c.label, language),
        tone: 'ok',
        title: t('reports.chip.okTitle', {
          label: c.label,
          name: c.approvedByName ?? '—',
          date: (c.approvedAt ?? '').slice(0, 10),
        }),
      }
    case 'changed': {
      const next = c.current?.value != null ? formatCitedValue(c.current.value, c.current.unit, language) : '—'
      return { text: `${pinned} → ${next}`, tone: 'stale', title: t('reports.chip.changedTitle', { label: c.label }) }
    }
    case 'reopened':
      return {
        text: pinned ?? pendingPlaceholder(c.label, language),
        tone: 'stale',
        title: t('reports.chip.reopenedTitle', { label: c.label }),
      }
    case 'missing':
      return { text: pinned ?? pendingPlaceholder(c.label, language), tone: 'stale', title: t('reports.chip.missing') }
    default:
      return {
        text: pendingPlaceholder(c.label, language),
        tone: 'pending',
        title: t('reports.chip.pendingTitle', { label: c.label }),
      }
  }
}

/** One sentence per refusing gate (shared/reports/lifecycle.ts ids). */
export function gateMessage(f: GateFailure, t: TFunction, names: (id: string) => string = (id) => id): string {
  const d = f.detail ?? {}
  const str = (k: string, fallback: string) => (typeof d[k] === 'string' ? d[k] : fallback)
  const list = (k: string) => (Array.isArray(d[k]) ? (d[k] as string[]) : [])
  const join = (xs: string[]) => xs.join(t('reports.listSeparator'))
  switch (f.gate) {
    case 'S1':
      return t('reports.gates.S1', { items: join(list('citations')) })
    case 'S3':
      return t('reports.gates.S3')
    case 'S6':
      return t('reports.gates.S6', { items: join(list('citations')) })
    case 'S7':
      return t('reports.gates.S7')
    case 'R1':
      return t('reports.gates.R1', { items: join(list('sections')) })
    case 'R2':
      return list('stale').length > 0
        ? t('reports.gates.R2stale', { items: join(list('stale')) })
        : t('reports.gates.R2', { items: join(list('sections')) })
    case 'R6':
      return t('reports.gates.R6', { items: join(list('users').map(names)) })
    case 'RS':
      return d.reason === 'freezer_is_signatory' ? t('reports.gates.RSself') : t('reports.gates.RS')
    case 'L1':
      return t('reports.gates.L1', { items: join(list('users').map(names)) })
    case 'L2':
      return t('reports.gates.L2')
    case 'L3':
      return t(`reports.gates.L3_${str('reason', 'missing')}`)
    case 'L4':
      return Number(d.staleSources ?? 0) > 0
        ? t('reports.gates.L4stale', { count: Number(d.staleSources) })
        : t('reports.gates.L4')
    case 'P1':
      return t('reports.gates.P1')
    case 'P2':
      return t('reports.gates.P2')
    case 'P3':
      return t(`reports.gates.P3_${str('reason', 'before_board')}`, { date: str('date', '') })
    case 'signatory':
      return t('reports.gates.signatory')
    case 'already_signed':
      return t('reports.gates.alreadySigned')
    case 'hash_mismatch':
      return t('reports.gates.hashMismatch')
    case 'lock':
      return t('reports.gates.lock', { name: str('user', '') })
    case 'state':
      return t('reports.gates.state')
    default:
      return t('reports.gates.unknown', { gate: f.gate })
  }
}

/** Message for an API error: the gates that refused, else the server's code. */
export function errorMessage(e: unknown, t: TFunction, names?: (id: string) => string): string {
  const failures = gateFailures(e)
  if (failures.length > 0) return failures.map((f) => gateMessage(f, t, names)).join(t('reports.sentenceSeparator'))
  if (isApiError(e)) return t(`reports.errors.${e.code}`, { defaultValue: e.message || t('reports.errors.generic') })
  return e instanceof Error && e.message ? e.message : t('reports.errors.generic')
}

/**
 * The readable form of a failed call, for dialogs that show `error.message`.
 * The original failure stays on `cause` for logs and the error boundary.
 */
export function readableError(e: unknown, t: TFunction, names?: (id: string) => string): Error {
  return Object.assign(new Error(errorMessage(e, t, names)), { cause: e })
}

/** `2026 年度` / `FY2026` — zh never uses FY. */
export const yearLabel = (year: number, lang: string) => (lang.startsWith('zh') ? `${year} 年度` : `FY${year}`)

/** What the lead report on /reports asks of this person next, and where that happens. */
export type NextStep = 'sign' | 'write' | 'drafting' | 'readThrough' | 'signoff' | 'publish' | 'published'

export function nextStep(r: {
  state: ReportState
  awaitingMySignature: boolean
  sections: { mine: number }
}): NextStep {
  if (r.awaitingMySignature) return 'sign'
  switch (r.state) {
    case 'drafting':
      return r.sections.mine > 0 ? 'write' : 'drafting'
    case 'in_review':
      return 'readThrough'
    case 'pending_signoff':
      return 'signoff'
    case 'locked':
      return 'publish'
    case 'published':
      return 'published'
  }
}

export function nextStepPath(id: string, step: NextStep): string {
  if (step === 'readThrough') return `/reports/${id}/read`
  if (step === 'write' || step === 'drafting') return `/reports/${id}`
  return `/reports/${id}?panel=signoff`
}

/** True when a chapter heading only repeats its single section's title ("1. About this report" or “一、关于本报告” over the same title). */
export function chapterRepeatsTitle(chapter: string, sectionTitles: string[]): boolean {
  if (sectionTitles.length !== 1) return false
  // Leading numbering: "1. ", "3．" or a Chinese ordinal with its separator ("一、", "十二、").
  const bare = chapter.replace(/^(?:[一二三四五六七八九十百]+[、．.]|[\d.\s、．]+)\s*/, '')
  return bare.trim() === (sectionTitles[0] ?? '').trim()
}

/** Sections grouped under their chapters, keeping document order. */
export function groupByChapter<S extends { chapter: string }>(
  sections: readonly S[],
): Array<{ chapter: string; sections: S[] }> {
  const out: Array<{ chapter: string; sections: S[] }> = []
  for (const s of sections) {
    const last = out.length > 0 ? out[out.length - 1] : null
    if (last && last.chapter === s.chapter) last.sections.push(s)
    else out.push({ chapter: s.chapter, sections: [s] })
  }
  return out
}

/** DOM id of a section in the long-form reader, shared by the document and its contents list. */
export const sectionAnchor = (id: string) => `section-${id}`
