import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import { Badge, EmptyState, moveRowFocus, SearchField, Select, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import GwpBar from './GwpBar'
import { GWP_CATEGORIES, gwpValue, type GwpCategory, type GwpRecord, type GwpSet } from './data'
import type { GwpLabels } from './labels'

export interface GwpFilters {
  search: string
  category: GwpCategory | 'all'
}

export default function GwpTable({
  rows,
  total,
  max,
  set,
  filters,
  onFilters,
  selectedId,
  onOpen,
  labels,
}: {
  rows: GwpRecord[]
  total: number
  max: number
  set: GwpSet
  filters: GwpFilters
  onFilters: (f: GwpFilters) => void
  selectedId: string | null
  onOpen: (g: GwpRecord) => void
  labels: GwpLabels
}) {
  const { t } = useTranslation()
  return (
    <TableFrame
      toolbar={
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <SearchField
            className="md:w-[320px]"
            value={filters.search}
            onChange={(search) => onFilters({ ...filters, search })}
            placeholder={t('gwp.searchPlaceholder')}
            clearLabel={t('gwp.clearSearch')}
          />
          <Select
            size="sm"
            className="md:w-[220px]"
            aria-label={t('gwp.allCategories')}
            value={filters.category}
            onChange={(e) => onFilters({ ...filters, category: e.target.value as GwpFilters['category'] })}
            options={[
              { value: 'all', label: t('gwp.allCategories') },
              ...GWP_CATEGORIES.map((c) => ({ value: c, label: labels.category(c) })),
            ]}
          />
          <span
            className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)] md:ml-auto"
            role="status"
          >
            {t('gwp.showing', { shown: rows.length, total, horizon: labels.set(set) })}
          </span>
        </div>
      }
      footer={rows.length > 0 ? <span>{t('gwp.table.logNote')}</span> : undefined}
    >
      {rows.length === 0 ? (
        <EmptyState
          variant="filtered"
          density="compact"
          title={t('gwp.empty')}
          onClearFilters={() => onFilters({ search: '', category: 'all' })}
        />
      ) : (
        <Table aria-label={t('gwp.tableLabel')} className="min-w-[820px]">
          <thead>
            <tr>
              <Th>{t('gwp.table.substance')}</Th>
              <Th>{t('gwp.table.formula')}</Th>
              <Th className="hidden xl:table-cell">{t('gwp.table.cas')}</Th>
              <Th>{t('gwp.table.category')}</Th>
              <Th className="min-w-[240px]">{labels.set(set)}</Th>
              <Th className="hidden lg:table-cell">{t('gwp.table.lifetime')}</Th>
              <Th className="w-10">
                <span className="sr-only">{t('gwp.expand')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g, i) => (
              <Tr key={g.id} interactive selected={g.id === selectedId} onClick={() => onOpen(g)} className="group">
                <Td>
                  <button
                    type="button"
                    data-gwp-row
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(g)
                    }}
                    onKeyDown={(e) => moveRowFocus(e, '[data-gwp-row]')}
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] text-left font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    {labels.gas(g)}
                    {g.isCommon && (
                      <Badge variant="gray" size="sm">
                        {t('gwp.commonBadge')}
                      </Badge>
                    )}
                  </button>
                </Td>
                <Td muted className="whitespace-nowrap font-mono">
                  {g.formula}
                </Td>
                <Td muted className="hidden whitespace-nowrap font-mono xl:table-cell">
                  {labels.cas(g)}
                </Td>
                <Td className="whitespace-nowrap">{labels.category(g.category)}</Td>
                <Td>
                  <GwpBar value={gwpValue(g, set)} max={max} index={i} />
                </Td>
                <Td muted className="hidden whitespace-nowrap lg:table-cell">
                  {labels.lifetime(g.lifetime)}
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
