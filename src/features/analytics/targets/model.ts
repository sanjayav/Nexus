/**
 * Climate-target rules (pure, unit-tested): kinds and statuses, the editor
 * form with its validation, the upsert body, card progress and the page
 * summary. Gap maths lives in ../components/targetGap (shared with Analytics).
 */
import type { TFunction } from 'i18next'
import type { PillTone } from '../../../ui'
import type { OrgTarget } from '../api'
import type { TargetGap } from '../components/targetGap'
import type { TargetInput } from './queries'

export type TargetKind = OrgTarget['kind']
export type TargetStatus = OrgTarget['status']

export const KINDS: TargetKind[] = ['sbti_near_term', 'sbti_long_term', 'net_zero', 'custom']
export const KIND_ACCENT: Record<TargetKind, string> = {
  sbti_near_term: 'var(--chart-s1)',
  sbti_long_term: 'var(--chart-s2)',
  net_zero: 'var(--chart-s3)',
  custom: 'var(--chart-8)',
}
export const STATUSES: TargetStatus[] = ['committed', 'validated', 'achieved', 'missed']
export const STATUS_TONE: Record<TargetStatus, PillTone> = {
  committed: 'warning',
  validated: 'success',
  achieved: 'brand',
  missed: 'danger',
}

/** Scope values are persisted as-is; only the display label is localised. */
export const SCOPE_OPTIONS = ['Scope 1', 'Scope 1+2', 'Scope 1+2+3', 'Scope 3 only'] as const
const SCOPE_KEY: Record<string, string> = {
  'Scope 1': 'scope1',
  'Scope 1+2': 'scope12',
  'Scope 1+2+3': 'scope123',
  'Scope 3 only': 'scope3Only',
}

export const kindOf = (k: string): TargetKind => ((KINDS as string[]).includes(k) ? (k as TargetKind) : 'custom')
export const statusOf = (s: string): TargetStatus =>
  (STATUSES as string[]).includes(s) ? (s as TargetStatus) : 'committed'
export const kindLabel = (t: TFunction, k: TargetKind) => t(`climateTargets.kinds.${k}.label`)
export const kindHelper = (t: TFunction, k: TargetKind) => t(`climateTargets.kinds.${k}.helper`)
export const statusLabel = (t: TFunction, s: TargetStatus) => t(`climateTargets.status.${s}`)
export function scopeLabel(t: TFunction, s: string): string {
  const key = SCOPE_KEY[s] as string | undefined
  if (key) return t(`climateTargets.scopes.${key}`)
  return s || t('climateTargets.scopes.scope123')
}

// ── Editor form ────────────────────────────────────────────

export interface TargetForm {
  kind: TargetKind
  label: string
  scope_coverage: string
  baseline_year: number
  baseline_value: number
  baseline_unit: string
  target_year: number
  target_reduction_pct: number
  status: TargetStatus
  notes: string
}

/** A new target defaults to an SBTi near-term 42 % cut from four years ago. */
export function formFor(initial: OrgTarget | null, thisYear = new Date().getFullYear()): TargetForm {
  return {
    kind: initial ? kindOf(initial.kind) : 'sbti_near_term',
    label: initial?.label ?? '',
    scope_coverage: initial?.scope_coverage ?? 'Scope 1+2',
    baseline_year: initial?.baseline_year ?? thisYear - 4,
    baseline_value: initial?.baseline_value ?? 0,
    baseline_unit: initial?.baseline_unit ?? 'tCO2e',
    target_year: initial?.target_year ?? thisYear + 5,
    target_reduction_pct: initial?.target_reduction_pct ?? 42,
    status: initial ? statusOf(initial.status) : 'committed',
    notes: initial?.notes ?? '',
  }
}

export type FormErrorKey = 'label' | 'baseline_year' | 'target_year' | 'baseline_value' | 'target_reduction_pct'

/** i18n key (under climateTargets.editor.errors) per invalid field. */
export function validateForm(f: TargetForm): Partial<Record<FormErrorKey, string>> {
  const out: Partial<Record<FormErrorKey, string>> = {}
  if (f.label.trim().length === 0) out.label = 'label'
  if (!(f.baseline_year > 1900 && f.baseline_year < 2100)) out.baseline_year = 'year'
  if (!(f.target_year > f.baseline_year && f.target_year <= 2100)) out.target_year = 'targetYear'
  if (!(f.baseline_value > 0)) out.baseline_value = 'baseline'
  if (!(f.target_reduction_pct > 0 && f.target_reduction_pct <= 100)) out.target_reduction_pct = 'pct'
  return out
}

/** Value the target commits to: baseline less the reduction. */
export const targetValueOf = (baseline: number, pct: number) => baseline * (1 - pct / 100)

export function toInput(f: TargetForm, frameworkId: string, id?: string): TargetInput {
  return {
    ...(id ? { id } : {}),
    framework_id: frameworkId,
    kind: f.kind,
    label: f.label.trim(),
    scope_coverage: f.scope_coverage,
    baseline_year: f.baseline_year,
    baseline_value: f.baseline_value,
    baseline_unit: f.baseline_unit,
    target_year: f.target_year,
    target_reduction_pct: f.target_reduction_pct,
    status: f.status,
    notes: f.notes || null,
  }
}

// ── Progress and summary ───────────────────────────────────

const clampPct = (v: number) => Math.max(0, Math.min(100, v))

/**
 * Share of the committed cut already achieved and where the straight-line
 * pathway expects the organisation to be, both 0–100 (null without actuals).
 */
export function progressOf(
  target: OrgTarget,
  gap: TargetGap | null,
): { targetValue: number; achievedPct: number | null; expectedPct: number | null } {
  const baseline = target.baseline_value
  const targetValue = targetValueOf(baseline, target.target_reduction_pct)
  const needed = baseline - targetValue
  const share = (v: number | null | undefined) =>
    v != null && needed > 0 ? clampPct(((baseline - v) / needed) * 100) : null
  return { targetValue, achievedPct: share(gap?.latest), expectedPct: share(gap?.expected) }
}

/** The target the pathway shows: the chosen one, else the SBTi near-term, else the first. */
export function primaryTarget(targets: OrgTarget[], selectedId: string | null): OrgTarget | null {
  return (
    targets.find((x) => x.id === selectedId) ??
    targets.find((x) => x.kind === 'sbti_near_term') ??
    targets.at(0) ??
    null
  )
}

export function groupByKind(targets: OrgTarget[]): Array<{ kind: TargetKind; items: OrgTarget[] }> {
  return KINDS.map((kind) => ({ kind, items: targets.filter((tg) => kindOf(tg.kind) === kind) })).filter(
    (g) => g.items.length > 0,
  )
}

export function summariseTargets(targets: OrgTarget[], now = new Date().getFullYear()) {
  const validated = targets.filter((x) => x.status === 'validated' || x.status === 'achieved').length
  const years = targets.map((x) => x.target_year).filter((y) => Number.isFinite(y) && y >= now)
  const nextYear = years.length ? Math.min(...years) : null
  return { total: targets.length, validated, nextYear, yearsLeft: nextYear == null ? null : nextYear - now }
}
