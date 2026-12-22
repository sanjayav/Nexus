import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import { EmptyState, moveRowFocus, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { FactorSourceBadge, PreferredMarker, isCnRegion, regionLabel } from '../../../components/factors'
import FactorToolbar from './FactorToolbar'
import { SCOPE_COLOR, activityLabel, categoryLabel, type FactorRow, type SortKey } from './model'
import type { FactorTableState } from './useFactorTable'

/** Arrow keys move between rows; Enter (native button) opens the factor. */

export default function FactorTable({
  table,
  isCn,
  selectedId,
  onOpen,
}: {
  table: FactorTableState
  isCn: boolean
  selectedId: string | null
  onOpen: (row: FactorRow) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const { visible, sort, toggleSort } = table
  // In the preferred-only view every row is preferred; the marker would only add noise.
  const showPreferred = table.filters.versions !== 'preferred'
  const sortOf = (k: SortKey) => (sort.key === k ? sort.dir : 'none')

  return (
    <TableFrame
      toolbar={<FactorToolbar table={table} />}
      maxHeight="min(70vh, 760px)"
      footer={visible.length > 0 ? <span>{t('efLibrary.table.footer')}</span> : undefined}
    >
      {visible.length === 0 ? (
        <EmptyState
          variant="filtered"
          density="compact"
          title={t('efLibrary.empty.title')}
          body={
            table.filters.versions === 'preferred' && !table.narrowed
              ? t('efLibrary.empty.preferredBody')
              : t('efLibrary.empty.body')
          }
          onClearFilters={table.clear}
        />
      ) : (
        <Table aria-label={t('efLibrary.listLabel')} className="min-w-[860px]">
          <thead>
            <tr>
              <Th sticky sort={sortOf('factor')} onSort={() => toggleSort('factor')}>
                {t('efLibrary.cols.factor')}
              </Th>
              <Th sticky>{t('efLibrary.cols.scope')}</Th>
              <Th sticky>{t('efLibrary.cols.region')}</Th>
              <Th sticky numeric sort={sortOf('value')} onSort={() => toggleSort('value')}>
                {t('efLibrary.cols.value')}
              </Th>
              <Th sticky>{t('efLibrary.cols.unit')}</Th>
              <Th sticky sort={sortOf('source')} onSort={() => toggleSort('source')}>
                {t('efLibrary.cols.source')}
              </Th>
              <Th sticky className="w-10">
                <span className="sr-only">{t('efLibrary.cols.actions')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <Tr
                key={row.id}
                interactive
                selected={row.id === selectedId}
                onClick={() => onOpen(row)}
                className={`group ${row.deprecated ? 'opacity-60' : ''}`}
              >
                <Td className="max-w-[340px]">
                  <button
                    type="button"
                    data-ef-row
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(row)
                    }}
                    onKeyDown={(e) => moveRowFocus(e, '[data-ef-row]')}
                    className="block w-full min-w-0 rounded-[var(--radius-sm)] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span className="block truncate font-medium text-[var(--text-primary)]">
                      {activityLabel(t, row.fuel_or_activity)}
                    </span>
                    <span className="block truncate text-caption text-[var(--text-tertiary)]">
                      {categoryLabel(t, row.category)}
                      {row.subcategory ? ` · ${categoryLabel(t, row.subcategory)}` : ''}
                    </span>
                  </button>
                </Td>
                <Td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: SCOPE_COLOR[row.scope] }} aria-hidden />
                    {t(`efLibrary.scope.${row.scope}`)}
                  </span>
                </Td>
                <Td className="whitespace-nowrap">{regionLabel(t, row.region)}</Td>
                <Td numeric className="font-medium text-[var(--text-primary)]">
                  {f.number(row.co2e_per_unit, { maxFraction: 6 })}
                </Td>
                <Td muted className="whitespace-nowrap">
                  {f.unit(row.unit)}
                </Td>
                <Td>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <FactorSourceBadge source={row.source} version={row.source_version} validFrom={row.valid_from} />
                    {showPreferred && row.preferred && !row.deprecated && (
                      <PreferredMarker regional={isCn ? isCnRegion(row.region) : true} />
                    )}
                    {row.deprecated && (
                      <span className="nx-pill" data-tone="neutral" data-size="sm">
                        {t('efLibrary.status.deprecated')}
                      </span>
                    )}
                  </span>
                </Td>
                <Td className="text-right">
                  <ChevronRight
                    className="inline h-4 w-4 text-[var(--text-quaternary)] transition-colors duration-micro group-hover:text-[var(--text-secondary)]"
                    aria-hidden
                  />
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
