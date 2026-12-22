import { useTranslation } from 'react-i18next'
import type { StatLedgerItem } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ConnectorConnectionRow, ConnectorImportSummary } from '../api'

/** The ingestion picture in four figures: what's connected, what's broken, freshness, CSV volume. */
export function useConnectorSummary(
  connections: ConnectorConnectionRow[] | undefined,
  imports: ConnectorImportSummary[] | undefined,
): StatLedgerItem[] {
  const { t } = useTranslation()
  const f = useFmt()
  const live = (connections ?? []).filter((c) => c.status !== 'disabled')
  const active = live.filter((c) => c.status === 'active').length
  const failing = live.filter((c) => c.status === 'error').length
  const lastSync = live.reduce<string | null>(
    (max, c) => (c.last_sync_at && (!max || c.last_sync_at > max) ? c.last_sync_at : max),
    null,
  )
  const rows = (imports ?? []).reduce((s, i) => s + i.rows_imported, 0)
  return [
    {
      id: 'connected',
      label: t('connectorsPage.summary.connected'),
      value: active,
      format: 'integer',
      tone: 'brand',
      loading: connections === undefined,
    },
    {
      id: 'attention',
      label: t('connectorsPage.summary.attention'),
      value: failing,
      format: 'integer',
      tone: failing > 0 ? 'danger' : 'neutral',
      hint: failing > 0 ? t('connectorsPage.summary.attentionHint') : t('connectorsPage.summary.allHealthy'),
      loading: connections === undefined,
    },
    {
      id: 'fresh',
      label: t('connectorsPage.summary.lastSync'),
      value: lastSync ? f.relative(lastSync) : t('connectorsPage.summary.never'),
      tone: 'neutral',
      loading: connections === undefined,
    },
    {
      id: 'csv',
      label: t('connectorsPage.summary.csvRows'),
      value: rows,
      format: 'integer',
      tone: 'info',
      hint: t('connectorsPage.summary.csvHint', { count: imports?.length ?? 0 }),
      loading: imports === undefined,
    },
  ]
}
