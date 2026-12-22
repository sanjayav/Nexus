import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock, Plus, RefreshCw } from 'lucide-react'
import { useIsFetching } from '@tanstack/react-query'
import type { PcafAssetCalculator } from '../../calculators/pcaf'
import { useAuth } from '../../lib/session'
import {
  Banner,
  Button,
  EmptyState,
  PageHeader,
  Select,
  Skeleton,
  SkeletonLedger,
  SkeletonTable,
  StateBoundary,
  Tooltip,
  notify,
} from '../../ui'
import { calcKeys, usePcafAssets, usePcafSummary } from './queries'
import PcafKpis from './pcaf/PcafKpis'
import FinancedByClassChart from './pcaf/FinancedByClassChart'
import DqProfile from './pcaf/DqProfile'
import ClassSummaryTable from './pcaf/ClassSummaryTable'
import SyncPanel from './pcaf/SyncPanel'
import PortfolioGrid from './pcaf/PortfolioGrid'
import AddAssetSheet from './pcaf/AddAssetSheet'

function yearOptions(): number[] {
  const y = new Date().getFullYear()
  return [y + 1, y, y - 1, y - 2, y - 3, y - 4]
}

/**
 * /calculators/pcaf — PCAF financed emissions (Scope 3 Category 15).
 * Needs `calculators.edit`. Financed emissions lead, then where they sit
 * (by asset class, by scope) and how good the data is, the roll-up table,
 * Sync to Scope 3, and the holdings table. "Add asset" opens the nine PCAF
 * asset-class calculators in a side sheet.
 */
export default function PcafPortfolio() {
  const { t } = useTranslation()
  const { permissions } = useAuth()
  const canEdit = permissions.includes('calculators.edit')
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [adding, setAdding] = useState(false)
  const [picked, setPicked] = useState<PcafAssetCalculator | null>(null)
  const assets = usePcafAssets(year, canEdit)
  const summary = usePcafSummary(year, canEdit)
  const fetching = useIsFetching({ queryKey: calcKeys.pcaf.all }) > 0

  if (!canEdit) {
    return (
      <>
        <PageHeader title={t('pcaf.page.title')} description={t('pcaf.page.lockedDescription')} />
        <EmptyState framed icon={Lock} title={t('pcaf.page.lockedTitle')} body={t('pcaf.page.lockedBody')} />
      </>
    )
  }

  const openAdd = () => {
    setPicked(null)
    setAdding(true)
  }
  const refresh = () => {
    void assets.refetch()
    void summary.refetch()
  }
  const list = assets.data ?? []
  const hasData = assets.data !== undefined && summary.data !== undefined
  const error = assets.error ?? summary.error
  const empty = hasData && list.length === 0 && summary.data.asset_count === 0

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: t('pcaf.page.breadcrumbCalculators'), to: '/calculators' },
          { label: t('pcaf.page.title') },
        ]}
        eyebrow={t('pcaf.page.eyebrow')}
        title={t('pcaf.page.title')}
        description={t('pcaf.page.description')}
        actions={
          <>
            <Select
              value={String(year)}
              onChange={(e) => setYear(Number(e.target.value))}
              aria-label={t('pcaf.page.reportingYear')}
              options={yearOptions().map((y) => ({ value: String(y), label: t('pcaf.page.fyOption', { year: y }) }))}
              className="w-[120px]"
            />
            <Tooltip content={t('pcaf.page.refresh')}>
              <Button
                variant="ghost"
                onClick={refresh}
                disabled={fetching}
                aria-label={t('pcaf.page.refresh')}
                icon={<RefreshCw className={`w-4 h-4 ${fetching ? 'animate-spin' : ''}`} />}
              />
            </Tooltip>
            <Button onClick={openAdd} icon={<Plus className="w-4 h-4" />}>
              {t('pcaf.page.addAsset')}
            </Button>
          </>
        }
      />

      <StateBoundary
        loading={assets.isPending || summary.isPending}
        hasData={hasData}
        error={hasData ? null : error}
        onRetry={refresh}
        errorState={{ title: t('pcaf.page.loadFailed') }}
        skeleton={
          <div className="space-y-6">
            <SkeletonLedger items={4} />
            <div className="grid gap-5 lg:grid-cols-12">
              <Skeleton className="lg:col-span-7 h-[300px]" rounded="lg" />
              <Skeleton className="lg:col-span-5 h-[300px]" rounded="lg" />
            </div>
            <SkeletonTable rows={5} cols={6} framed />
          </div>
        }
        empty={empty}
        emptyState={{
          art: 'noData',
          title: t('pcaf.page.emptyTitle', { year }),
          body: t('pcaf.page.emptyBody'),
          cta: { label: t('pcaf.page.addAsset'), onClick: openAdd },
        }}
      >
        {() =>
          summary.data && (
            <div className="space-y-10">
              <div className="space-y-6">
                {error != null && <Banner tone="danger" title={t('pcaf.page.refreshFailed')} />}
                <PcafKpis summary={summary.data} />
                <div className="grid gap-5 lg:grid-cols-12 items-stretch">
                  <FinancedByClassChart className="lg:col-span-7" rows={summary.data.by_asset_class} />
                  <DqProfile className="lg:col-span-5" assets={list} />
                </div>
              </div>
              {summary.data.by_asset_class.length > 0 && <ClassSummaryTable rows={summary.data.by_asset_class} />}
              <PortfolioGrid assets={list} onAdd={openAdd} />
              <SyncPanel reportingYear={year} disabled={list.length === 0} />
            </div>
          )
        }
      </StateBoundary>

      <AddAssetSheet
        open={adding}
        onClose={() => setAdding(false)}
        picked={picked}
        onPick={setPicked}
        reportingYear={year}
        onSaved={() => {
          setPicked(null)
          setAdding(false)
          notify.success(t('pcaf.drawer.saved'))
        }}
      />
    </>
  )
}
