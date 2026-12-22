import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PreferredEmissionFactor } from '../api'
import {
  applyFilters,
  DEFAULT_FILTERS,
  sortRows,
  toFactorRow,
  uniqueSorted,
  type FactorFilters,
  type FactorRow,
  type SortDir,
  type SortKey,
} from './model'

/** Filter, facet and sort state for the factor table. */
export function useFactorTable(data: PreferredEmissionFactor[] | undefined) {
  const { t, i18n } = useTranslation()
  const [filters, setFilters] = useState<FactorFilters>(DEFAULT_FILTERS)
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'factor', dir: 'asc' })

  const rows = useMemo<FactorRow[]>(() => (data ?? []).map((r) => toFactorRow(r)), [data])

  const facets = useMemo(
    () => ({
      sources: uniqueSorted(rows.map((r) => r.source)),
      categories: uniqueSorted(rows.map((r) => r.category)),
      regions: uniqueSorted(rows.map((r) => r.region)),
      years: uniqueSorted(rows.map((r) => r.year)).reverse(),
    }),
    [rows],
  )

  const beforeScope = useMemo(() => applyFilters(rows, filters, t), [rows, filters, t])
  const scopeCounts = useMemo(
    () => ({
      all: beforeScope.length,
      1: beforeScope.filter((r) => r.scope === 1).length,
      2: beforeScope.filter((r) => r.scope === 2).length,
      3: beforeScope.filter((r) => r.scope === 3).length,
    }),
    [beforeScope],
  )

  const visible = useMemo(() => {
    const scoped = filters.scope === 'all' ? beforeScope : beforeScope.filter((r) => String(r.scope) === filters.scope)
    return sortRows(scoped, sort.key, sort.dir, t, i18n.language)
  }, [beforeScope, filters.scope, sort, t, i18n.language])

  const set = <K extends keyof FactorFilters>(key: K, value: FactorFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }))
  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'value' ? 'desc' : 'asc' },
    )

  const narrowed =
    filters.search !== '' ||
    filters.scope !== 'all' ||
    filters.source !== 'all' ||
    filters.category !== 'all' ||
    filters.region !== 'all' ||
    filters.year !== 'all'

  return {
    rows,
    visible,
    facets,
    scopeCounts,
    filters,
    set,
    narrowed,
    clear: () => setFilters({ ...DEFAULT_FILTERS, versions: 'all' }),
    sort,
    toggleSort,
  }
}

export type FactorTableState = ReturnType<typeof useFactorTable>
