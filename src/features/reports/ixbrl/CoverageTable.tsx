import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState, SegmentedControl, StatusPill, Table, TableFrame, TableToolbar, Td, Th, Tr } from '../../../ui'
import type { IxbrlPreviewResult } from '../api'

type Filter = 'all' | 'missing' | 'mapped'

/** Concept coverage — every required concept and whether it has a mapped value. Gaps first on demand. */
export default function CoverageTable({ coverage }: { coverage: IxbrlPreviewResult['coverage'] }) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<Filter>('all')
  if (coverage.length === 0) {
    return <EmptyState framed density="compact" title={t('ixbrl.coverage.empty')} />
  }
  const missing = coverage.filter((c) => !c.mapped).length
  const rows = coverage.filter((c) => filter === 'all' || (filter === 'missing') === !c.mapped)

  return (
    <TableFrame
      maxHeight={560}
      toolbar={
        <TableToolbar
          filters={
            <SegmentedControl
              size="sm"
              aria-label={t('ixbrl.coverage.status')}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('ixbrl.facts.filterAll', { count: coverage.length }) },
                { value: 'missing', label: t('ixbrl.coverage.filterMissing', { count: missing }) },
                { value: 'mapped', label: t('ixbrl.coverage.filterMapped', { count: coverage.length - missing }) },
              ]}
            />
          }
        />
      }
    >
      {rows.length === 0 ? (
        <EmptyState variant="filtered" density="compact" onClearFilters={() => setFilter('all')} />
      ) : (
        <Table className="min-w-[640px]">
          <caption className="sr-only">{t('ixbrl.tabs.coverage')}</caption>
          <thead>
            <tr>
              <Th sticky>{t('ixbrl.coverage.concept')}</Th>
              <Th sticky>{t('ixbrl.coverage.framework')}</Th>
              <Th sticky>{t('ixbrl.coverage.source')}</Th>
              <Th sticky>{t('ixbrl.coverage.status')}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <Tr key={c.conceptId + (c.valueId ?? '')}>
                <Td className="max-w-[480px]">
                  <span className="block truncate font-medium text-[var(--text-primary)]">{c.label}</span>
                  <span className="block truncate font-mono text-caption text-[var(--text-tertiary)]">
                    {c.conceptId}
                  </span>
                </Td>
                <Td muted className="whitespace-nowrap">
                  {t(`ixbrl.frameworks.${c.framework}`, { defaultValue: c.framework.toUpperCase() })}
                </Td>
                <Td muted className="whitespace-nowrap">
                  {c.griCode ? `GRI ${c.griCode}` : '—'}
                </Td>
                <Td>
                  {c.mapped ? (
                    <StatusPill tone="success" size="sm">
                      {t('ixbrl.coverage.mapped')}
                    </StatusPill>
                  ) : (
                    <StatusPill tone="warning" size="sm" dot>
                      {t('ixbrl.coverage.missing')}
                    </StatusPill>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
