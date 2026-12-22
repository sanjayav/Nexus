import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Plus } from 'lucide-react'
import { Button, PageHeader, Section, SkeletonLedger, SkeletonTable, StatLedger, StateBoundary, notify } from '../../ui'
import JargonTooltip from '../../components/JargonTooltip'
import { RegionFactorPanel, isCnRegion, sourceKey } from '../../components/factors'
import { downloadCsv } from '../../lib/csv'
import { useOrgMarket } from '../../lib/queries'
import { useFactorLibrary } from './queries'
import { useFactorTable } from './ef/useFactorTable'
import { toCsvRows, type FactorRow } from './ef/model'
import FactorTable from './ef/FactorTable'
import FactorDetailSheet from './ef/FactorDetailSheet'
import AddFactorSheet from './ef/AddFactorSheet'
import VendorMatch from './ef/VendorMatch'
import Publishers from './ef/Publishers'

/**
 * /data/ef-library — the emission-factor library: every factor the
 * calculators can use, with its publisher, version, region and validity, and
 * the preferred row per activity and region for this organisation's market.
 */
export default function EFLibrary() {
  const { t } = useTranslation()
  const market = useOrgMarket()
  const library = useFactorLibrary()
  const table = useFactorTable(library.data)
  const [adding, setAdding] = useState(false)
  const [sheet, setSheet] = useState<{ row: FactorRow | null; open: boolean }>({ row: null, open: false })

  const { rows } = table
  const preferred = rows.filter((r) => r.preferred && !r.deprecated).length
  const deprecated = rows.filter((r) => r.deprecated).length
  const sources = new Set(rows.map((r) => r.source)).size
  const cnOfficial = rows.filter(
    (r) => isCnRegion(r.region) && ['mee', 'meeNbs', 'gbt'].includes(sourceKey(r.source)),
  ).length
  const open = (row: FactorRow) => setSheet({ row, open: true })

  const exportCsv = () => {
    downloadCsv(`emission-factors-${new Date().toISOString().slice(0, 10)}.csv`, toCsvRows(table.visible))
    notify.success(t('efLibrary.toast.exported', { count: table.visible.length }))
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: t('efLibrary.breadcrumb.data') }, { label: t('efLibrary.breadcrumb.current') }]}
        title={t('efLibrary.title')}
        description={
          <>
            {market.isCn ? t('efLibrary.description.prefixCn') : t('efLibrary.description.prefix')}{' '}
            <JargonTooltip term="IPCC AR5" iconOnly /> {t('efLibrary.description.suffix')}
          </>
        }
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download className="h-4 w-4" />}
              onClick={exportCsv}
              disabled={table.visible.length === 0}
            >
              {t('efLibrary.actions.export')}
            </Button>
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
              {t('efLibrary.actions.addFactor')}
            </Button>
          </>
        }
      />

      <StateBoundary
        loading={library.isPending}
        error={library.error}
        hasData={library.data !== undefined}
        onRetry={() => void library.refetch()}
        errorState={{ title: t('efLibrary.loadError.title'), body: t('efLibrary.loadError.body') }}
        skeleton={
          <div className="space-y-8">
            <SkeletonLedger items={4} />
            <SkeletonTable rows={8} cols={6} framed />
          </div>
        }
        empty={library.isSuccess && rows.length === 0}
        emptyState={{
          art: 'noData',
          title: t('efLibrary.emptyLibrary.title'),
          body: t('efLibrary.emptyLibrary.body'),
          cta: { label: t('efLibrary.actions.addFactor'), onClick: () => setAdding(true) },
        }}
      >
        <div className="space-y-10">
          <StatLedger
            aria-label={t('efLibrary.kpi.label')}
            items={[
              {
                id: 'preferred',
                label: market.isCn ? t('efLibrary.kpi.preferredRegion') : t('efLibrary.kpi.preferred'),
                value: preferred,
                tone: 'brand',
                hint: t('efLibrary.kpi.preferredHint'),
                onClick: () => table.set('versions', 'preferred'),
              },
              {
                id: 'total',
                label: t('efLibrary.kpi.total'),
                value: rows.length,
                hint: t('efLibrary.kpi.totalHint'),
                onClick: () => table.set('versions', 'all'),
              },
              market.isCn
                ? {
                    id: 'cn',
                    label: t('efLibrary.kpi.cnOfficial'),
                    value: cnOfficial,
                    tone: 'brand',
                    hint: t('efLibrary.kpi.cnOfficialHint'),
                  }
                : {
                    id: 'sources',
                    label: t('efLibrary.kpi.sources'),
                    value: sources,
                    hint: t('efLibrary.kpi.sourcesHint'),
                  },
              {
                id: 'deprecated',
                label: t('efLibrary.kpi.deprecated'),
                value: deprecated,
                tone: deprecated > 0 ? 'warning' : 'neutral',
                hint: t('efLibrary.kpi.deprecatedHint'),
                onClick: deprecated > 0 ? () => table.set('versions', 'all') : undefined,
              },
            ]}
          />

          {market.isCn && <RegionFactorPanel rows={rows} layout="wide" />}

          <FactorTable
            table={table}
            isCn={market.isCn}
            selectedId={sheet.open ? (sheet.row?.id ?? null) : null}
            onOpen={open}
          />

          <Section title={t('efLibrary.vendor.title')} description={t('efLibrary.vendor.hint')}>
            <VendorMatch />
          </Section>

          <Section title={t('efLibrary.references.title')} description={t('efLibrary.references.subtitle')} divided>
            <Publishers rows={rows} isCn={market.isCn} />
          </Section>
        </div>
      </StateBoundary>

      <FactorDetailSheet
        row={sheet.row}
        open={sheet.open}
        rows={rows}
        isCn={market.isCn}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        onSelect={open}
      />

      <AddFactorSheet
        open={adding}
        onOpenChange={setAdding}
        defaultRegion={market.isCn ? 'CN' : 'GLOBAL'}
        defaultSource={market.isCn ? 'MEE' : 'DEFRA'}
      />
    </>
  )
}
