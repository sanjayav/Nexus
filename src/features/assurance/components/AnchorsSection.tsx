import { Trans, useTranslation } from 'react-i18next'
import { Bitcoin, Download, RefreshCw } from 'lucide-react'
import {
  Button,
  Section,
  SkeletonTable,
  StateBoundary,
  StatusPill,
  Table,
  TableFrame,
  Td,
  Th,
  Tooltip,
  notify,
} from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { blockchain, type ChainAnchor } from '../api'
import { shortHash } from '../model'

/** OpenTimestamps anchors of the chain tip, with their .ots receipts. */
export default function AnchorsSection({
  anchors,
  loading,
  error,
  refreshing,
  onRefresh,
  onAnchor,
  anchoring,
  canAnchor,
}: {
  anchors: ChainAnchor[] | undefined
  loading: boolean
  error: unknown
  refreshing: boolean
  onRefresh: () => void
  onAnchor: () => void
  anchoring: boolean
  canAnchor: boolean
}) {
  const { t } = useTranslation()
  const f = useFmt()

  const download = async (a: ChainAnchor) => {
    try {
      await blockchain.downloadAnchorReceipt(a.id, `nexus-chain-${a.tip_block_number}.ots`)
    } catch {
      notify.error(t('blockchain.toast.downloadFailed'))
    }
  }

  return (
    <Section
      title={t('blockchain.anchors.title')}
      description={t('blockchain.anchors.description')}
      actions={
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />}
          onClick={onRefresh}
          disabled={refreshing}
        >
          {t('blockchain.anchors.refresh')}
        </Button>
      }
    >
      <StateBoundary
        loading={loading}
        error={error}
        hasData={anchors !== undefined}
        onRetry={onRefresh}
        empty={anchors?.length === 0}
        compact
        skeleton={<SkeletonTable rows={3} cols={5} />}
        errorState={{ title: t('blockchain.anchors.loadTitle'), body: t('blockchain.anchors.loadBody') }}
        emptyState={{
          art: 'published',
          framed: true,
          density: 'compact',
          title: t('blockchain.anchors.emptyTitle'),
          body: t('blockchain.anchors.emptyBody'),
          cta: canAnchor
            ? {
                label: t('blockchain.actions.anchor'),
                onClick: onAnchor,
                disabled: anchoring,
                icon: <Bitcoin className="h-3.5 w-3.5" />,
              }
            : undefined,
        }}
      >
        {() => (
          <TableFrame
            footer={
              <span>
                <Trans
                  i18nKey="blockchain.anchors.footnote"
                  components={{
                    code: <code className="font-mono" />,
                    link: (
                      <a
                        href="https://opentimestamps.org"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--color-brand)] underline-offset-2 hover:underline"
                      />
                    ),
                  }}
                />
              </span>
            }
          >
            <Table className="min-w-[680px]">
              <thead>
                <tr>
                  <Th>{t('blockchain.anchors.cols.anchored')}</Th>
                  <Th>{t('blockchain.anchors.cols.tipHash')}</Th>
                  <Th numeric>{t('blockchain.anchors.cols.block')}</Th>
                  <Th>{t('blockchain.anchors.cols.status')}</Th>
                  <Th className="text-right">{t('blockchain.anchors.cols.receipt')}</Th>
                </tr>
              </thead>
              <tbody>
                {(anchors ?? []).map((a) => (
                  <tr key={a.id}>
                    <Td className="whitespace-nowrap tabular-nums !text-[var(--text-primary)]">
                      {f.tableDateTime(a.anchored_at)}
                    </Td>
                    <Td className="font-mono text-caption" title={a.tip_hash}>
                      {shortHash(a.tip_hash)}
                    </Td>
                    <Td numeric className="font-mono">
                      #{a.tip_block_number}
                    </Td>
                    <Td>
                      {a.status === 'confirmed' ? (
                        <StatusPill tone="success" dot size="sm">
                          {t('blockchain.anchors.confirmed', { height: a.bitcoin_block_height ?? '—' })}
                        </StatusPill>
                      ) : a.status === 'pending' ? (
                        <StatusPill tone="warning" dot size="sm">
                          {t('blockchain.anchors.pending')}
                        </StatusPill>
                      ) : (
                        <StatusPill tone="danger" size="sm" title={a.error_message ?? undefined}>
                          {t('blockchain.anchors.failed')}
                        </StatusPill>
                      )}
                    </Td>
                    <Td className="text-right">
                      {a.receipt_size ? (
                        <Tooltip content={t('blockchain.anchors.receiptLabel', { block: a.tip_block_number })}>
                          <Button
                            variant="ghost"
                            size="xs"
                            icon={<Download className="h-3.5 w-3.5" />}
                            onClick={() => void download(a)}
                            aria-label={t('blockchain.anchors.receiptLabel', { block: a.tip_block_number })}
                          >
                            {t('blockchain.anchors.receipt', { size: `${f.number(a.receipt_size)} B` })}
                          </Button>
                        </Tooltip>
                      ) : (
                        <span className="text-caption text-[var(--text-tertiary)]">
                          {t('blockchain.anchors.noReceipt')}
                        </span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableFrame>
        )}
      </StateBoundary>
    </Section>
  )
}
