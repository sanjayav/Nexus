import { useTranslation } from 'react-i18next'
import { SearchField, SegmentedControl, Select } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { regionLabel, sourceTitle } from '../../../components/factors'
import { categoryLabel, type ScopeFilter, type VersionView } from './model'
import type { FactorTableState } from './useFactorTable'

/** Search, scope switch and facet filters above the factor table. */
export default function FactorToolbar({ table }: { table: FactorTableState }) {
  const { t } = useTranslation()
  const f = useFmt()
  const { filters, set, facets, scopeCounts } = table
  const all = (label: string) => ({ value: 'all', label })

  const scopeOption = (value: ScopeFilter, label: string, count: number) => ({
    value,
    label: (
      <span className="inline-flex items-center gap-1.5">
        {label}
        <span className="tabular-nums text-[var(--text-tertiary)]">{f.number(count)}</span>
      </span>
    ),
  })

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <SearchField
          className="lg:w-[320px]"
          value={filters.search}
          onChange={(v) => set('search', v)}
          placeholder={t('efLibrary.search.placeholder')}
          clearLabel={t('efLibrary.search.clear')}
        />
        <div className="overflow-x-auto">
          <SegmentedControl<ScopeFilter>
            size="sm"
            aria-label={t('efLibrary.scopeTabs')}
            value={filters.scope}
            onChange={(v) => set('scope', v)}
            options={[
              scopeOption('all', t('efLibrary.tabs.all'), scopeCounts.all),
              scopeOption('1', t('efLibrary.scope.1'), scopeCounts[1]),
              scopeOption('2', t('efLibrary.scope.2'), scopeCounts[2]),
              scopeOption('3', t('efLibrary.scope.3'), scopeCounts[3]),
            ]}
          />
        </div>
        <span
          className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)] lg:ml-auto"
          role="status"
        >
          {t('efLibrary.filters.resultCount', { count: table.visible.length })}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        <Select
          size="sm"
          aria-label={t('efLibrary.filters.versionsLabel')}
          value={filters.versions}
          onChange={(e) => set('versions', e.target.value as VersionView)}
          options={[
            { value: 'preferred', label: t('efLibrary.filters.versions.preferred') },
            { value: 'current', label: t('efLibrary.filters.versions.current') },
            { value: 'all', label: t('efLibrary.filters.versions.all') },
          ]}
        />
        <Select
          size="sm"
          aria-label={t('efLibrary.filters.allSources')}
          value={filters.source}
          onChange={(e) => set('source', e.target.value)}
          options={[
            all(t('efLibrary.filters.allSources')),
            ...facets.sources.map((s) => ({ value: s, label: sourceTitle(t, s) })),
          ]}
        />
        <Select
          size="sm"
          aria-label={t('efLibrary.filters.allCategories')}
          value={filters.category}
          onChange={(e) => set('category', e.target.value)}
          options={[
            all(t('efLibrary.filters.allCategories')),
            ...facets.categories.map((c) => ({ value: c, label: categoryLabel(t, c) })),
          ]}
        />
        <Select
          size="sm"
          aria-label={t('efLibrary.filters.allRegions')}
          value={filters.region}
          onChange={(e) => set('region', e.target.value)}
          options={[
            all(t('efLibrary.filters.allRegions')),
            ...facets.regions.map((r) => ({ value: r, label: regionLabel(t, r) })),
          ]}
        />
        <Select
          size="sm"
          aria-label={t('efLibrary.filters.allYears')}
          value={filters.year}
          onChange={(e) => set('year', e.target.value)}
          options={[all(t('efLibrary.filters.allYears')), ...facets.years.map((y) => ({ value: y, label: y }))]}
        />
      </div>
    </div>
  )
}
