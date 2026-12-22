import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bitcoin, ShieldCheck } from 'lucide-react'
import {
  Button,
  PageHeader,
  Section,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  Tooltip,
  notify,
  type StatLedgerItem,
} from '../../ui'
import { errorMessage } from '../../lib/http/client'
import { useFmt } from '../../lib/fmt'
import { hasPermission } from '../../lib/rbac'
import { useAuth } from '../../lib/session'
import { useAnchorTip, useAnchors, useChainVerification, useLedger } from './queries'
import { toLedgerRow, type LedgerRow } from './model'
import ChainVerdict from './components/ChainVerdict'
import LedgerTable from './components/LedgerTable'
import BlockSheet from './components/BlockSheet'
import AnchorsSection from './components/AnchorsSection'
import ChainFaq from './components/ChainFaq'

/**
 * /admin/audit-chain — the tamper-evident ledger. Leads with the verdict
 * (is the chain intact?), then the figures, the ledger itself, the Bitcoin
 * anchors and a plain-language explainer.
 */
export default function AuditChain() {
  const { t } = useTranslation()
  const f = useFmt()
  const { permissions } = useAuth()
  const canAnchor = hasPermission(permissions, 'reports.publish')

  const ledger = useLedger()
  const verify = useChainVerification()
  const anchors = useAnchors()
  const anchorTip = useAnchorTip()
  const [openId, setOpenId] = useState<string | null>(null)

  /** Newest block first. */
  const rows = useMemo(() => (ledger.data ?? []).map(toLedgerRow).sort((a, b) => b.block - a.block), [ledger.data])
  const openIndex = rows.findIndex((r) => r.id === openId)
  const openRow = openIndex >= 0 ? rows[openIndex] : null

  const openBlock = (block: number) => {
    const row = rows.find((r) => r.block === block)
    if (row) setOpenId(row.id)
  }

  const runVerify = async () => {
    const res = await verify.refetch()
    if (res.error) notify.error(t('blockchain.toast.verifyFailed'), { description: errorMessage(res.error) })
  }

  const runAnchor = async () => {
    try {
      const r = await anchorTip.mutateAsync()
      if (r.alreadyAnchored) notify.success(t('blockchain.toast.alreadyAnchored'))
      else
        notify.success(t('blockchain.toast.anchored'), {
          description: t('blockchain.toast.anchoredBody', { block: r.tip_block, size: f.number(r.receipt_size) }),
        })
    } catch (e) {
      notify.error(t('blockchain.toast.anchorFailed'), { description: errorMessage(e) })
    }
  }

  const latestAnchor = anchors.data?.[0]
  const stats: StatLedgerItem[] = [
    { id: 'records', label: t('blockchain.kpi.records'), value: rows.length, loading: ledger.isPending },
    {
      id: 'anchored',
      label: t('blockchain.kpi.anchored'),
      value: rows.filter((r) => r.status === 'anchored').length,
      loading: ledger.isPending,
    },
    {
      id: 'pending',
      label: t('blockchain.kpi.pending'),
      value: rows.filter((r) => r.status === 'submitted').length,
      tone: rows.some((r) => r.status === 'submitted') ? 'warning' : 'neutral',
      loading: ledger.isPending,
    },
    {
      id: 'latest',
      label: t('blockchain.kpi.latestBlock'),
      value: rows[0] ? `#${rows[0].block}` : '—',
      loading: ledger.isPending,
    },
    {
      id: 'anchors',
      label: t('blockchain.kpi.anchors'),
      value: anchors.data?.length ?? 0,
      hint: latestAnchor
        ? t('blockchain.kpi.anchorsHint', { time: f.relative(latestAnchor.anchored_at) })
        : t('blockchain.kpi.anchorsNone'),
      loading: anchors.isPending,
    },
  ]

  return (
    <div className="space-y-10">
      <div>
        <PageHeader
          title={t('blockchain.title')}
          description={t('blockchain.description')}
          actions={
            <>
              {canAnchor && (
                <Tooltip content={t('blockchain.actions.anchorHint')}>
                  <Button
                    variant="secondary"
                    icon={<Bitcoin className="h-4 w-4" />}
                    loading={anchorTip.isPending}
                    onClick={() => void runAnchor()}
                  >
                    {anchorTip.isPending ? t('blockchain.actions.anchoring') : t('blockchain.actions.anchor')}
                  </Button>
                </Tooltip>
              )}
              <Button
                icon={<ShieldCheck className="h-4 w-4" />}
                loading={verify.isFetching}
                onClick={() => void runVerify()}
              >
                {verify.isFetching
                  ? t('blockchain.actions.verifying')
                  : verify.data
                    ? t('blockchain.actions.verifyAgain')
                    : t('blockchain.actions.verify')}
              </Button>
            </>
          }
        />
        <ChainVerdict
          report={verify.data}
          checking={verify.isFetching}
          failed={verify.isError}
          checkedAt={verify.dataUpdatedAt}
          onOpenBlock={openBlock}
        />
        <StatLedger items={stats} aria-label={t('blockchain.title')} />
      </div>

      <Section title={t('blockchain.ledger.title')} description={t('blockchain.ledger.description')}>
        <StateBoundary
          loading={ledger.isPending}
          error={ledger.error}
          hasData={ledger.data !== undefined}
          onRetry={() => void ledger.refetch()}
          skeleton={<SkeletonTable rows={8} cols={7} />}
          errorState={{ title: t('blockchain.ledger.loadTitle'), body: t('blockchain.ledger.loadBody') }}
        >
          {() => (
            <LedgerTable
              rows={rows}
              brokenAt={verify.data?.verified === false ? verify.data.brokenAt : null}
              selectedId={openId}
              onOpen={(r: LedgerRow) => setOpenId(r.id)}
            />
          )}
        </StateBoundary>
      </Section>

      <AnchorsSection
        anchors={anchors.data}
        loading={anchors.isPending}
        error={anchors.error}
        refreshing={anchors.isFetching && !anchors.isPending}
        onRefresh={() => void anchors.refetch()}
        onAnchor={() => void runAnchor()}
        anchoring={anchorTip.isPending}
        canAnchor={canAnchor}
      />

      <ChainFaq />

      <BlockSheet
        row={openRow}
        previous={openIndex >= 0 ? (rows[openIndex + 1] ?? null) : null}
        next={openIndex > 0 ? (rows[openIndex - 1] ?? null) : null}
        onClose={() => setOpenId(null)}
        onOpen={(r) => setOpenId(r.id)}
      />
    </div>
  )
}
