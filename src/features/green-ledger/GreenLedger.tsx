import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import {
  Button,
  EmptyState,
  PageHeader,
  Section,
  Select,
  Skeleton,
  SkeletonLedger,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  TableFrame,
  SegmentedControl,
  notify,
  useConfirm,
} from '../../ui'
import { useAuth } from '../../lib/session'
import { hasPermission } from '../../lib/rbac'
import { errorMessage } from '../../lib/http/client'
import type { CarbonCredit, GreenCertificate } from './api'
import { useDeleteLedgerRecord, useGreenLedger, type LedgerKind } from './queries'
import Scope2Hero from './components/Scope2Hero'
import LedgerCharts from './components/LedgerCharts'
import CertificateTable from './components/CertificateTable'
import CreditTable from './components/CreditTable'
import CertificateSheet from './components/CertificateSheet'
import CreditSheet from './components/CreditSheet'
import RetireCreditSheet from './components/RetireCreditSheet'
import { useExchangeItems } from './components/exchangeItems'
import { RecordsFooter } from './components/RecordsFooter'

type Sheet =
  | { kind: 'eac'; row: GreenCertificate | null }
  | { kind: 'credit'; row: CarbonCredit | null }
  | { kind: 'retire'; row: CarbonCredit }

/**
 * Green power & carbon credits (/data/green-ledger). Energy attribute
 * certificates (绿证 / 绿电交易 / I-REC / PPA) feed market-based Scope 2;
 * retired carbon credits (CCER, CEA, VCS…) feed the exchange climate
 * disclosure. Totals are computed server-side (server/ledger/greenLedger.ts).
 */
export default function GreenLedger() {
  const { t } = useTranslation()
  const { permissions } = useAuth()
  const canEdit = hasPermission(permissions, 'data.upload')
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const thisYear = new Date().getFullYear()
  const year = Number(params.get('year')) || thisYear
  const tab: LedgerKind = params.get('tab') === 'credits' ? 'credit' : 'eac'
  const ledger = useGreenLedger(year)
  const remove = useDeleteLedgerRecord(year)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const exchangeItems = useExchangeItems(ledger.data?.totals)

  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (value == null) n.delete(key)
        else n.set(key, value)
        return n
      },
      { replace: true },
    )

  const confirmDelete = async (kind: LedgerKind, id: string, label: string) => {
    const ok = await confirm({
      title: t(kind === 'eac' ? 'greenLedger.delete.certTitle' : 'greenLedger.delete.creditTitle', { label }),
      description: t('greenLedger.delete.body'),
      confirmLabel: t('greenLedger.delete.confirm'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await remove.mutateAsync({ kind, id })
      notify.success(t('greenLedger.delete.done'))
    } catch (e) {
      notify.error(t('greenLedger.delete.failed'), { description: errorMessage(e) })
    }
  }

  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3]
  const data = ledger.data
  const certs = data?.certificates ?? []
  const credits = data?.credits ?? []
  const rows = tab === 'eac' ? certs.length : credits.length

  return (
    <>
      <PageHeader
        title={t('greenLedger.title')}
        description={t('greenLedger.description')}
        actions={
          <>
            <Select
              aria-label={t('greenLedger.year')}
              className="w-32"
              value={String(year)}
              onChange={(e) => setParam('year', e.target.value === String(thisYear) ? null : e.target.value)}
              options={years.map((y) => ({ value: String(y), label: t('greenLedger.fy', { year: y }) }))}
            />
            {canEdit && (
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setSheet({ kind: tab, row: null })}>
                {tab === 'eac' ? t('greenLedger.addCert') : t('greenLedger.addCredit')}
              </Button>
            )}
          </>
        }
      />

      <StateBoundary
        loading={ledger.isPending}
        error={ledger.error}
        hasData={data !== undefined}
        onRetry={() => void ledger.refetch()}
        errorState={{ title: t('greenLedger.loadError'), body: t('greenLedger.loadErrorBody') }}
        skeleton={<LedgerSkeleton />}
      >
        {() =>
          data && (
            <div
              className={`space-y-10 transition-opacity duration-150 ${ledger.isPlaceholderData ? 'opacity-60' : ''}`}
              aria-busy={ledger.isPlaceholderData}
            >
              <Scope2Hero totals={data.totals} year={year} />

              <Section title={t('greenLedger.charts.heading')} description={t('greenLedger.charts.description')}>
                <LedgerCharts totals={data.totals} />
              </Section>

              <Section
                id="ledger-records"
                title={t('greenLedger.records')}
                description={tab === 'eac' ? t('greenLedger.tabs.eacHint') : t('greenLedger.tabs.creditHint')}
              >
                <TableFrame
                  maxHeight={560}
                  toolbar={
                    <SegmentedControl<LedgerKind>
                      size="sm"
                      aria-label={t('greenLedger.records')}
                      value={tab}
                      onChange={(id) => setParam('tab', id === 'credit' ? 'credits' : null)}
                      options={[
                        { value: 'eac', label: t('greenLedger.tabs.eac'), count: certs.length },
                        { value: 'credit', label: t('greenLedger.tabs.credit'), count: credits.length },
                      ]}
                    />
                  }
                  footer={rows > 0 ? <RecordsFooter tab={tab} certs={certs} credits={credits} /> : undefined}
                >
                  {rows === 0 ? (
                    <EmptyState
                      art={tab === 'eac' ? 'connect' : 'target'}
                      density="compact"
                      title={tab === 'eac' ? t('greenLedger.empty.certTitle') : t('greenLedger.empty.creditTitle')}
                      body={tab === 'eac' ? t('greenLedger.empty.certBody') : t('greenLedger.empty.creditBody')}
                      cta={
                        canEdit
                          ? {
                              label: tab === 'eac' ? t('greenLedger.addCert') : t('greenLedger.addCredit'),
                              onClick: () => setSheet({ kind: tab, row: null }),
                              icon: <Plus className="h-4 w-4" />,
                            }
                          : undefined
                      }
                    />
                  ) : tab === 'eac' ? (
                    <CertificateTable
                      rows={certs}
                      canEdit={canEdit}
                      onEdit={(row) => setSheet({ kind: 'eac', row })}
                      onDelete={(row) =>
                        void confirmDelete(
                          'eac',
                          row.id,
                          row.certificate_id ?? t(`greenLedger.instrumentsShort.${row.instrument_type}`),
                        )
                      }
                    />
                  ) : (
                    <CreditTable
                      rows={credits}
                      canEdit={canEdit}
                      onEdit={(row) => setSheet({ kind: 'credit', row })}
                      onRetire={(row) => setSheet({ kind: 'retire', row })}
                      onDelete={(row) =>
                        void confirmDelete(
                          'credit',
                          row.id,
                          row.registry_id ?? row.project_name ?? t(`greenLedger.standards.${row.standard}`),
                        )
                      }
                    />
                  )}
                </TableFrame>
              </Section>

              <Section title={t('greenLedger.exchange.title')} description={t('greenLedger.exchange.subtitle')}>
                <StatLedger aria-label={t('greenLedger.ledgerAria', { year })} items={exchangeItems} />
                <p className="mt-3 max-w-[65ch] text-caption text-[var(--text-tertiary)]">
                  {t('greenLedger.exchange.note')}
                </p>
              </Section>
            </div>
          )
        }
      </StateBoundary>

      {sheet?.kind === 'eac' && <CertificateSheet year={year} row={sheet.row} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'credit' && <CreditSheet year={year} row={sheet.row} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'retire' && <RetireCreditSheet year={year} row={sheet.row} onClose={() => setSheet(null)} />}
    </>
  )
}

function LedgerSkeleton() {
  return (
    <div className="space-y-10">
      <Skeleton className="block w-full" height={248} rounded="lg" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="block w-full" height={320} rounded="lg" />
        <Skeleton className="block w-full" height={320} rounded="lg" />
      </div>
      <SkeletonTable rows={4} />
      <SkeletonLedger items={5} />
    </div>
  )
}
