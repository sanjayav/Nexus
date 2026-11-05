/**
 * Presentation helpers shared by the report screens: status tones, how a
 * citation chip reads, and a human sentence for every gate that refused.
 */
import type { TFunction } from 'i18next'
import type { PillTone } from '../../ui'
import type { GateFailure, ReportState, SectionStatus } from '../../../shared/reports/lifecycle'
import { formatCitedValue, pendingPlaceholder } from '../../../shared/reports/format'
import type { ChipView } from './editorModel'
import type { CitationDto } from './api'

export const REPORT_STATE_TONE: Record<ReportState, PillTone> = {
  drafting: 'neutral', in_review: 'info', pending_signoff: 'warning', locked: 'success', published: 'brand',
}

export const SECTION_TONE: Record<SectionStatus, PillTone> = {
  not_started: 'neutral', drafting: 'info', in_review: 'warning', returned: 'danger', final: 'success',
}

export function chipView(c: CitationDto | undefined, language: 'zh' | 'en', t: TFunction): ChipView {
  if (!c) return { text: '?', tone: 'stale', title: t('reports.chip.missing') }
  const pinned = c.value != null ? formatCitedValue(c.value, c.unit, language) : null
  switch (c.status) {
    case 'ok':
      return { text: pinned!, tone: 'ok', title: t('reports.chip.okTitle', { label: c.label, name: c.approvedByName ?? '—', date: (c.approvedAt ?? '').slice(0, 10) }) }
    case 'changed': {
      const next = c.current?.value != null ? formatCitedValue(c.current.value, c.current.unit, language) : '—'
      return { text: `${pinned} → ${next}`, tone: 'stale', title: t('reports.chip.changedTitle', { label: c.label }) }
    }
    case 'reopened':
      return { text: pinned ?? pendingPlaceholder(c.label, language), tone: 'stale', title: t('reports.chip.reopenedTitle', { label: c.label }) }
    case 'missing':
      return { text: pinned ?? pendingPlaceholder(c.label, language), tone: 'stale', title: t('reports.chip.missing') }
    default:
      return { text: pendingPlaceholder(c.label, language), tone: 'pending', title: t('reports.chip.pendingTitle', { label: c.label }) }
  }
}

/** One sentence per refusing gate (shared/reports/lifecycle.ts ids). */
export function gateMessage(f: GateFailure, t: TFunction, names: (id: string) => string = id => id): string {
  const d = (f.detail ?? {}) as Record<string, unknown>
  const list = (k: string) => (Array.isArray(d[k]) ? (d[k] as string[]) : [])
  const join = (xs: string[]) => xs.join(t('reports.listSeparator'))
  switch (f.gate) {
    case 'S1': return t('reports.gates.S1', { items: join(list('citations')) })
    case 'S3': return t('reports.gates.S3')
    case 'S6': return t('reports.gates.S6', { items: join(list('citations')) })
    case 'S7': return t('reports.gates.S7')
    case 'R1': return t('reports.gates.R1', { items: join(list('sections')) })
    case 'R2': return list('stale').length > 0 ? t('reports.gates.R2stale', { items: join(list('stale')) }) : t('reports.gates.R2', { items: join(list('sections')) })
    case 'R6': return t('reports.gates.R6', { items: join(list('users').map(names)) })
    case 'RS': return d.reason === 'freezer_is_signatory' ? t('reports.gates.RSself') : t('reports.gates.RS')
    case 'L1': return t('reports.gates.L1', { items: join(list('users').map(names)) })
    case 'L2': return t('reports.gates.L2')
    case 'L3': return t(`reports.gates.L3_${String(d.reason ?? 'missing')}`)
    case 'L4': return Number(d.staleSources ?? 0) > 0 ? t('reports.gates.L4stale', { count: Number(d.staleSources) }) : t('reports.gates.L4')
    case 'P1': return t('reports.gates.P1')
    case 'P2': return t('reports.gates.P2')
    case 'P3': return t(`reports.gates.P3_${String(d.reason ?? 'before_board')}`, { date: String(d.date ?? '') })
    case 'signatory': return t('reports.gates.signatory')
    case 'already_signed': return t('reports.gates.alreadySigned')
    case 'hash_mismatch': return t('reports.gates.hashMismatch')
    case 'lock': return t('reports.gates.lock', { name: String(d.user ?? '') })
    case 'state': return t('reports.gates.state')
    default: return t('reports.gates.unknown', { gate: f.gate })
  }
}

/** Message for an API error: the gates that refused, else the server's code. */
export function errorMessage(e: unknown, t: TFunction, names?: (id: string) => string): string {
  const err = e as { failures?: GateFailure[]; code?: string; message?: string }
  if (err?.failures && err.failures.length > 0) return err.failures.map(f => gateMessage(f, t, names)).join(t('reports.sentenceSeparator'))
  if (err?.code && err.code !== 'error') return t(`reports.errors.${err.code}`, { defaultValue: err.message ?? t('reports.errors.generic') })
  return err?.message ?? t('reports.errors.generic')
}

/** `2026 年度` / `FY2026` — zh never uses FY. */
export const yearLabel = (year: number, lang: string) => (lang.startsWith('zh') ? `${year} 年度` : `FY${year}`)
