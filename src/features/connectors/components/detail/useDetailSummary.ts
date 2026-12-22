import { useTranslation } from 'react-i18next'
import type { StatLedgerItem } from '../../../../ui'
import { useFmt } from '../../../../lib/fmt'
import type { ConnectorConnectionRow, ConnectorSyncRun } from '../../api'

/** Health of one connection: freshness, last run volume (with the per-run series), reliability. */
export function useDetailSummary(c: ConnectorConnectionRow, runs: ConnectorSyncRun[]): StatLedgerItem[] {
  const { t } = useTranslation()
  const f = useFmt()
  const finished = runs.filter((r) => r.status === 'complete' || r.status === 'failed')
  const ok = finished.filter((r) => r.status === 'complete').length
  const last = runs.at(0)
  const series = [...runs].reverse().map((r) => r.rows_imported)
  return [
    {
      id: 'last',
      label: t('connectorDetail.fields.lastSync'),
      value: c.last_sync_at ? f.relative(c.last_sync_at) : t('connectorDetail.fields.never'),
      hint: c.last_sync_at ? f.dateTime(c.last_sync_at) : undefined,
      tone: c.status === 'error' ? 'danger' : 'neutral',
    },
    {
      id: 'rows',
      label: t('connectorDetail.summary.lastRun'),
      value: last ? last.rows_imported : null,
      format: 'integer',
      tone: 'brand',
      spark: series.length > 1 ? series : undefined,
      hint: last
        ? t('connectorDetail.summary.lastRunHint', {
            fetched: f.number(last.rows_fetched),
            failed: f.number(last.rows_failed),
          })
        : t('connectorDetail.summary.noRuns'),
    },
    {
      id: 'reliability',
      label: t('connectorDetail.summary.reliability'),
      value: finished.length > 0 ? (ok / finished.length) * 100 : null,
      unit: finished.length > 0 ? '%' : undefined,
      format: 'integer',
      tone: finished.length > 0 && ok < finished.length ? 'warning' : 'success',
      hint: t('connectorDetail.summary.reliabilityHint', { ok, count: finished.length }),
    },
  ]
}
