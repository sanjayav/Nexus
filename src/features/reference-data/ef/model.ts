import type { TFunction } from 'i18next'
import { dataYear, regionLabel, sourceKey } from '../../../components/factors'
import { toNumber } from '../../../lib/fmt'
import type { PreferredEmissionFactor } from '../api'

/** A library row with its deprecation state (valid_to in the past). */
export type FactorRow = PreferredEmissionFactor & { deprecated: boolean; year: string }

export function toFactorRow(r: PreferredEmissionFactor, now = Date.now()): FactorRow {
  const validTo = r.valid_to ? new Date(r.valid_to).getTime() : null
  return { ...r, deprecated: validTo !== null && validTo < now, year: dataYear(r) }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
const humanize = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

export function categoryLabel(t: TFunction, c: string | null | undefined): string {
  if (!c) return '—'
  return t(`efLibrary.categories.${slug(c)}`, { defaultValue: humanize(c) })
}

export function activityLabel(t: TFunction, name: string): string {
  return t(`efLibrary.activities.${slug(name)}`, { defaultValue: name })
}

/** Which versions of each activity group the table lists. */
export type VersionView = 'preferred' | 'current' | 'all'
export type ScopeFilter = 'all' | '1' | '2' | '3'
export type SortKey = 'factor' | 'value' | 'source' | 'year'
export type SortDir = 'asc' | 'desc'

export interface FactorFilters {
  search: string
  scope: ScopeFilter
  source: string
  category: string
  region: string
  year: string
  versions: VersionView
}

export const DEFAULT_FILTERS: FactorFilters = {
  search: '',
  scope: 'all',
  source: 'all',
  category: 'all',
  region: 'all',
  year: 'all',
  versions: 'preferred',
}

/** Rows that pass every filter except scope (the scope control shows counts over this set). */
export function applyFilters(rows: FactorRow[], f: FactorFilters, t: TFunction): FactorRow[] {
  const q = f.search.trim().toLowerCase()
  return rows.filter((r) => {
    if (f.versions === 'preferred' && (!r.preferred || r.deprecated)) return false
    if (f.versions === 'current' && r.deprecated) return false
    if (f.source !== 'all' && r.source !== f.source) return false
    if (f.category !== 'all' && r.category !== f.category) return false
    if (f.region !== 'all' && r.region !== f.region) return false
    if (f.year !== 'all' && r.year !== f.year) return false
    if (!q) return true
    const hay = [
      r.fuel_or_activity,
      activityLabel(t, r.fuel_or_activity),
      r.category,
      categoryLabel(t, r.category),
      r.subcategory ?? '',
      r.source,
      r.source_version ?? '',
      r.unit,
      r.region,
      regionLabel(t, r.region),
    ]
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
}

export function sortRows(rows: FactorRow[], key: SortKey, dir: SortDir, t: TFunction, locale: string): FactorRow[] {
  const sign = dir === 'asc' ? 1 : -1
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
  const cmp: Record<SortKey, (a: FactorRow, b: FactorRow) => number> = {
    factor: (a, b) => collator.compare(activityLabel(t, a.fuel_or_activity), activityLabel(t, b.fuel_or_activity)),
    value: (a, b) => (toNumber(a.co2e_per_unit) ?? 0) - (toNumber(b.co2e_per_unit) ?? 0),
    source: (a, b) => collator.compare(a.source, b.source),
    year: (a, b) => collator.compare(a.year, b.year),
  }
  return [...rows].sort((a, b) => sign * cmp[key](a, b) || collator.compare(a.region, b.region))
}

/** CSV export of what the table shows (raw values, machine-readable headers). */
export const CSV_COLUMNS = [
  'scope',
  'category',
  'subcategory',
  'fuel_or_activity',
  'region',
  'unit',
  'co2e_per_unit',
  'co2_per_unit',
  'ch4_per_unit',
  'n2o_per_unit',
  'source',
  'source_version',
  'valid_from',
  'valid_to',
  'preferred',
] as const

export function toCsvRows(rows: FactorRow[]): unknown[][] {
  return [[...CSV_COLUMNS], ...rows.map((r) => CSV_COLUMNS.map((c) => r[c]))]
}

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

/** Scope dot colours: the scope chart tokens (dark leaf → leaf → lime). */
export const SCOPE_COLOR: Record<number, string> = { 1: 'var(--chart-s1)', 2: 'var(--chart-s2)', 3: 'var(--chart-s3)' }

/** Every version of the same activity group (scope · category · activity · region), preferred first. */
export function versionsOf(row: FactorRow, rows: FactorRow[]): FactorRow[] {
  return rows
    .filter(
      (r) =>
        r.scope === row.scope &&
        r.category === row.category &&
        r.fuel_or_activity === row.fuel_or_activity &&
        r.region === row.region,
    )
    .sort((a, b) => Number(b.preferred) - Number(a.preferred) || b.valid_from.localeCompare(a.valid_from))
}

export type Publisher = 'mee' | 'gbt' | 'iea' | 'defra' | 'ipcc' | 'epa' | 'other'

/** MEE and the MEE/NBS joint grid factors are one publisher on screen. */
export function publisherOf(source: string): Publisher {
  const k = sourceKey(source)
  return k === 'meeNbs' ? 'mee' : k
}

/** Count of current preferred factors per publisher, largest first. */
export function preferredByPublisher(rows: FactorRow[]): Array<{ id: Publisher; count: number }> {
  const counts = new Map<Publisher, number>()
  for (const r of rows) {
    if (!r.preferred || r.deprecated) continue
    const p = publisherOf(r.source)
    counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  return [...counts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count)
}
