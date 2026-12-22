import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import {
  EmptyState,
  moveRowFocus,
  SearchField,
  SegmentedControl,
  Select,
  Table,
  TableFrame,
  Td,
  Th,
  Tr,
} from '../../../ui'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { useRoleLabel } from './useRoleLabel'
import type { DisclosureStandard } from '../api'
import { CADENCES, rowKey, type GapFilter, type StandardFilters } from './model'

/** Quiet gap note: an amber dot and what is missing, so a page of gaps doesn't become a wall of pills. */
function GapNote({ row }: { row: DisclosureStandard }) {
  const { t } = useTranslation()
  const gaps = [
    !row.definition && t('dataStandard.row.noDefinition'),
    !row.calc_method && t('dataStandard.row.noMethod'),
  ].filter(Boolean)
  if (gaps.length === 0)
    return <span className="text-caption text-[var(--text-tertiary)]">{t('dataStandard.row.complete')}</span>
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-caption text-[var(--text-secondary)]">
      <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--status-warning)]" aria-hidden />
      {gaps.join(' · ')}
    </span>
  )
}

export default function StandardTable({
  groups,
  count,
  filters,
  onFilters,
  onClear,
  selectedKey,
  onOpen,
}: {
  groups: Array<{ section: string; rows: DisclosureStandard[] }>
  count: number
  filters: StandardFilters
  onFilters: (f: StandardFilters) => void
  onClear: () => void
  selectedKey: string | null
  onOpen: (row: DisclosureStandard) => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const roleLabel = useRoleLabel()

  return (
    <TableFrame
      maxHeight="min(72vh, 820px)"
      toolbar={
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center">
          <SearchField
            className="xl:w-[300px]"
            value={filters.search}
            onChange={(search) => onFilters({ ...filters, search })}
            placeholder={t('dataStandard.searchPlaceholder')}
            clearLabel={t('dataStandard.clearSearch')}
          />
          <div className="overflow-x-auto">
            <SegmentedControl<StandardFilters['cadence']>
              size="sm"
              aria-label={t('dataStandard.cadenceAria')}
              value={filters.cadence}
              onChange={(cadence) => onFilters({ ...filters, cadence })}
              options={[
                { value: 'all', label: t('dataStandard.allCadences') },
                ...CADENCES.map((c) => ({ value: c, label: t(`dataStandard.cadence.${c}`) })),
              ]}
            />
          </div>
          <Select
            size="sm"
            className="xl:w-[220px]"
            aria-label={t('dataStandard.gaps.label')}
            value={filters.gap}
            onChange={(e) => onFilters({ ...filters, gap: e.target.value as GapFilter })}
            options={(['all', 'definition', 'method', 'owner'] as const).map((g) => ({
              value: g,
              label: t(`dataStandard.gaps.${g}`),
            }))}
          />
          <span
            className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)] xl:ml-auto"
            role="status"
          >
            {t('dataStandard.resultCount', { count })}
          </span>
        </div>
      }
      footer={count > 0 ? <span>{t('dataStandard.catalog.subtitle')}</span> : undefined}
    >
      {count === 0 ? (
        <EmptyState variant="filtered" density="compact" onClearFilters={onClear} />
      ) : (
        <Table aria-label={t('dataStandard.catalog.label')} className="min-w-[960px]">
          <thead>
            <tr>
              <Th sticky className="w-[110px]">
                {t('dataStandard.cols.code')}
              </Th>
              <Th sticky>{t('dataStandard.cols.disclosure')}</Th>
              <Th sticky>{t('dataStandard.cols.unit')}</Th>
              <Th sticky>{t('dataStandard.cols.cadence')}</Th>
              <Th sticky>{t('dataStandard.chain.dataOwner')}</Th>
              <Th sticky>{t('dataStandard.cols.gaps')}</Th>
              <Th sticky className="w-10">
                <span className="sr-only">{t('dataStandard.cols.open')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.section || '_'}>
                <tr className="pointer-events-none">
                  <th colSpan={7} scope="colgroup" className="!bg-[var(--bg-subtle)] !px-4 !py-2 text-left">
                    <span className="text-small font-medium text-[var(--text-primary)]">
                      {g.section || t('dataStandard.otherSection')}
                    </span>
                    <span className="ml-2 text-caption font-normal tabular-nums text-[var(--text-tertiary)]">
                      {t('dataStandard.sectionCount', { count: g.rows.length })}
                    </span>
                  </th>
                </tr>
                {g.rows.map((r) => {
                  const key = rowKey(r)
                  return (
                    <Tr
                      key={key}
                      interactive
                      selected={key === selectedKey}
                      onClick={() => onOpen(r)}
                      className="group"
                    >
                      <Td className="whitespace-nowrap font-mono text-caption text-[var(--text-secondary)]">
                        {r.gri_code}
                      </Td>
                      <Td className="max-w-[420px]">
                        <button
                          type="button"
                          data-ds-row
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpen(r)
                          }}
                          onKeyDown={(e) => moveRowFocus(e, '[data-ds-row]')}
                          className="block w-full truncate rounded-[var(--radius-sm)] text-left font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                        >
                          {itemLabel(r, i18n.language)}
                        </button>
                      </Td>
                      <Td muted className="whitespace-nowrap">
                        {r.unit ? f.unit(r.unit) : '—'}
                      </Td>
                      <Td className="whitespace-nowrap">{r.cadence ? t(`dataStandard.cadence.${r.cadence}`) : '—'}</Td>
                      <Td className={`whitespace-nowrap ${r.data_owner_role ? '' : '!text-[var(--text-tertiary)]'}`}>
                        {roleLabel(r.data_owner_role)}
                      </Td>
                      <Td>
                        <GapNote row={r} />
                      </Td>
                      <Td className="text-right">
                        <ChevronRight
                          className="inline h-4 w-4 text-[var(--text-quaternary)] transition-colors duration-micro group-hover:text-[var(--text-secondary)]"
                          aria-hidden
                        />
                      </Td>
                    </Tr>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
