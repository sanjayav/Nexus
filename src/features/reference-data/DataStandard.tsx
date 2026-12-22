import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader, Select, SkeletonLedger, SkeletonTable, StatLedger, StateBoundary } from '../../ui'
import { useFramework, FRAMEWORKS } from '../../lib/frameworks'
import { useDisclosureStandard } from './queries'
import type { DisclosureStandard } from './api'
import {
  DEFAULT_STANDARD_FILTERS,
  filterStandard,
  groupBySection,
  rowKey,
  standardStats,
  type GapFilter,
  type StandardFilters,
} from './standard/model'
import StandardTable from './standard/StandardTable'
import StandardSheet from './standard/StandardSheet'

/**
 * /admin/data-standard — one canonical definition, calculation method,
 * cadence and ownership chain (owner → reviewer → approver) per disclosure,
 * so every site in scope reports the same thing the same way.
 */
export default function DataStandard() {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const { active: framework, setActive } = useFramework()
  const standard = useDisclosureStandard(framework.id)
  const [filters, setFilters] = useState<StandardFilters>(DEFAULT_STANDARD_FILTERS)
  const [sheet, setSheet] = useState<{ row: DisclosureStandard | null; open: boolean }>({ row: null, open: false })

  const rows = useMemo(() => standard.data ?? [], [standard.data])
  const visible = useMemo(() => filterStandard(rows, filters, zh), [rows, filters, zh])
  const groups = useMemo(() => groupBySection(visible, zh), [visible, zh])
  const stats = standardStats(rows)
  const showGaps = (gap: GapFilter) => () => setFilters({ ...DEFAULT_STANDARD_FILTERS, gap })
  const missing = (n: number) =>
    stats.total - n > 0 ? t('dataStandard.stats.missing', { count: stats.total - n }) : t('dataStandard.stats.allSet')

  return (
    <>
      <PageHeader
        eyebrow={t('dataStandard.header.eyebrow')}
        title={t('dataStandard.header.title')}
        description={t('dataStandard.header.subtitle')}
        actions={
          <Select
            className="w-full sm:w-[300px]"
            aria-label={t('dataStandard.framework')}
            value={framework.id}
            onChange={(e) => {
              setActive(e.target.value)
              setFilters(DEFAULT_STANDARD_FILTERS)
            }}
            options={FRAMEWORKS.filter((fw) => fw.status === 'active').map((fw) => ({
              value: fw.id,
              label: `${fw.code} · ${(zh && fw.nameZh) || fw.name}`,
            }))}
          />
        }
      />

      <StateBoundary
        loading={standard.isPending}
        error={standard.error}
        hasData={standard.data !== undefined}
        onRetry={() => void standard.refetch()}
        errorState={{ title: t('dataStandard.errorTitle') }}
        skeleton={
          <div className="space-y-8">
            <SkeletonLedger items={4} />
            <SkeletonTable rows={8} cols={5} framed />
          </div>
        }
        empty={standard.isSuccess && rows.length === 0}
        emptyState={{
          art: 'noData',
          title: t('dataStandard.emptyTitle', { code: framework.code }),
          body: t('dataStandard.emptyBody'),
        }}
      >
        <div className="space-y-10">
          <StatLedger
            aria-label={t('dataStandard.stats.label')}
            items={[
              {
                id: 'definitions',
                label: t('dataStandard.stats.definitions'),
                value: stats.total ? (stats.withDefinition / stats.total) * 100 : 0,
                format: 'percent',
                tone: stats.withDefinition === stats.total ? 'success' : 'warning',
                hint: missing(stats.withDefinition),
                onClick: stats.withDefinition < stats.total ? showGaps('definition') : undefined,
              },
              {
                id: 'methods',
                label: t('dataStandard.stats.calcMethods'),
                value: stats.withMethod,
                tone: stats.withMethod === stats.total ? 'success' : 'neutral',
                hint: missing(stats.withMethod),
                onClick: stats.withMethod < stats.total ? showGaps('method') : undefined,
              },
              {
                id: 'owners',
                label: t('dataStandard.stats.ownershipChains'),
                value: stats.withChain,
                tone: stats.withChain === stats.total ? 'success' : 'neutral',
                hint: t('dataStandard.stats.completeChains', { n: stats.withChain, total: stats.total }),
                onClick: stats.withChain < stats.total ? showGaps('owner') : undefined,
              },
              {
                id: 'disclosures',
                label: t('dataStandard.stats.disclosures'),
                value: stats.total,
                hint: framework.code,
              },
            ]}
          />

          <StandardTable
            groups={groups}
            count={visible.length}
            filters={filters}
            onFilters={setFilters}
            onClear={() => setFilters(DEFAULT_STANDARD_FILTERS)}
            selectedKey={sheet.open && sheet.row ? rowKey(sheet.row) : null}
            onOpen={(row) => setSheet({ row, open: true })}
          />
        </div>
      </StateBoundary>

      <StandardSheet row={sheet.row} open={sheet.open} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </>
  )
}
