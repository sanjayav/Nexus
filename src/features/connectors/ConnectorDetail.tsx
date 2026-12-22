import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarRange, MoreHorizontal, RefreshCw, Unplug } from 'lucide-react'
import {
  Banner,
  Button,
  EmptyState,
  Menu,
  PageHeader,
  Section,
  SkeletonCard,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  StatusPill,
  notify,
  useConfirm,
} from '../../ui'
import { errorMessage, isApiError } from '../../lib/http/client'
import { useFmt } from '../../lib/fmt'
import { CONNECTION_TONE, adapterName } from './model'
import { useConnection, useConnectorCatalogue, useDisconnect, useSyncConnection } from './queries'
import ConnectionFacts from './components/detail/ConnectionFacts'
import FieldMappingTable from './components/detail/FieldMappingTable'
import SyncRangeDialog from './components/detail/SyncRangeDialog'
import SyncRunsTable from './components/detail/SyncRunsTable'
import { useDetailSummary } from './components/detail/useDetailSummary'
import type { ConnectorConnectionRow, ConnectorSyncRun } from './api'

/**
 * /data/connectors/:id — one connection: health, sync on demand (default: the
 * last 12 months, or a chosen window), the run history and the field mapping.
 * Disconnect clears the encrypted tokens server-side but keeps the history.
 */
export default function ConnectorDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const { t } = useTranslation()
  const q = useConnection(id)
  const notFound = isApiError(q.error) && (q.error.status === 404 || q.error.status === 400)

  return (
    <StateBoundary
      loading={q.isPending}
      error={notFound ? null : q.error}
      hasData={q.data !== undefined}
      onRetry={() => void q.refetch()}
      empty={notFound}
      skeleton={
        <div className="space-y-8">
          <SkeletonCard />
          <SkeletonTable rows={4} cols={6} framed />
        </div>
      }
      errorState={{ title: t('connectorDetail.errors.loadTitle'), body: t('connectorDetail.errors.loadBody') }}
      emptyState={{
        art: 'connect',
        title: t('connectorDetail.errors.notFound'),
        body: t('connectorDetail.errors.notFoundBody'),
        cta: { label: t('connectorDetail.allConnectors'), to: '/data/connectors' },
      }}
    >
      {() => q.data && <ConnectionView connection={q.data.connection} runs={q.data.runs} />}
    </StateBoundary>
  )
}

function ConnectionView({ connection: c, runs }: { connection: ConnectorConnectionRow; runs: ConnectorSyncRun[] }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const catalogue = useConnectorCatalogue()
  const sync = useSyncConnection(c.id)
  const disconnect = useDisconnect(c.id)
  const [rangeOpen, setRangeOpen] = useState(false)
  const summary = useDetailSummary(c, runs)
  const adapter = catalogue.data?.adapters.find((a) => a.id === c.provider)
  const disabled = c.status === 'disabled'
  const tone = CONNECTION_TONE[c.status]

  const runSync = async (range: { fromDate?: string; toDate?: string } = {}) => {
    try {
      const r = await sync.mutateAsync(range)
      const msg = t('connectorDetail.toast.syncResult', {
        imported: f.number(r.rowsImported),
        fetched: f.number(r.rowsFetched),
        failed: f.number(r.rowsFailed),
      })
      if (r.rowsFailed > 0) notify.warning(msg)
      else notify.success(msg)
      setRangeOpen(false)
    } catch (e) {
      notify.error(t('connectorDetail.errors.sync'), { description: errorMessage(e) })
    }
  }

  const runDisconnect = async () => {
    const ok = await confirm({
      title: t('connectorDetail.disconnect.confirmTitle', { name: c.display_name }),
      description: t('connectorDetail.disconnect.body'),
      confirmLabel: t('connectorDetail.disconnect.button'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await disconnect.mutateAsync()
      notify.success(t('connectorDetail.toast.disconnected'))
      void navigate('/data/connectors')
    } catch (e) {
      notify.error(t('connectorDetail.errors.disconnect'), { description: errorMessage(e) })
    }
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: t('connectorDetail.breadcrumbs.connectors'), to: '/data/connectors' },
          { label: c.display_name },
        ]}
        title={c.display_name}
        description={`${adapter ? adapterName(adapter, i18n.language.startsWith('zh')) : c.provider} · ${t(`connectorDetail.authTypes.${c.auth_type}`)}`}
        meta={
          <StatusPill tone={tone.tone} dot={tone.dot}>
            {t(`connectorDetail.connectionStatus.${c.status}`)}
          </StatusPill>
        }
        actions={
          <>
            <Button
              icon={<RefreshCw className="h-4 w-4" />}
              loading={sync.isPending && !rangeOpen}
              disabled={disabled}
              onClick={() => void runSync()}
            >
              {t('connectorDetail.sync.syncNow')}
            </Button>
            <Menu
              align="end"
              aria-label={t('connectorDetail.moreActions')}
              items={[
                {
                  id: 'range',
                  label: t('connectorDetail.sync.rangeTitle'),
                  icon: <CalendarRange className="h-4 w-4" />,
                  disabled,
                  onSelect: () => setRangeOpen(true),
                },
                { id: 'sep', separator: true },
                {
                  id: 'disconnect',
                  label: t('connectorDetail.disconnect.button'),
                  icon: <Unplug className="h-4 w-4" />,
                  danger: true,
                  disabled,
                  onSelect: () => void runDisconnect(),
                },
              ]}
              trigger={(props) => (
                <Button
                  {...props}
                  variant="secondary"
                  aria-label={t('connectorDetail.moreActions')}
                  icon={<MoreHorizontal className="h-4 w-4" />}
                />
              )}
            />
          </>
        }
      />

      <div className="space-y-10">
        {c.last_sync_error && c.status === 'error' && (
          <Banner tone="danger" title={t('connectorDetail.errors.lastSyncFailed')}>
            {c.last_sync_error}
          </Banner>
        )}
        {disabled && (
          <Banner tone="neutral" title={t('connectorDetail.disabled.title')}>
            {t('connectorDetail.disabled.body')}
          </Banner>
        )}

        <StatLedger aria-label={t('connectorDetail.fields.summary')} items={summary} />

        <Section title={t('connectorDetail.history.heading')} description={t('connectorDetail.sync.help')}>
          {runs.length === 0 ? (
            <EmptyState
              art="connect"
              framed
              density="compact"
              title={t('connectorDetail.history.emptyTitle')}
              body={t('connectorDetail.history.empty')}
              cta={
                disabled
                  ? undefined
                  : {
                      label: t('connectorDetail.sync.syncNow'),
                      onClick: () => void runSync(),
                      icon: <RefreshCw className="h-3.5 w-3.5" />,
                    }
              }
            />
          ) : (
            <SyncRunsTable runs={runs} />
          )}
        </Section>

        {adapter && adapter.fieldMappings.length > 0 && (
          <Section title={t('connectorDetail.mapping.heading')} description={t('connectorDetail.mapping.intro')}>
            <FieldMappingTable mappings={adapter.fieldMappings} />
          </Section>
        )}

        <Section title={t('connectorDetail.facts.heading')}>
          <ConnectionFacts connection={c} />
        </Section>
      </div>

      <SyncRangeDialog
        open={rangeOpen}
        busy={sync.isPending}
        onClose={() => setRangeOpen(false)}
        onSync={(r) => void runSync(r)}
      />
    </>
  )
}
