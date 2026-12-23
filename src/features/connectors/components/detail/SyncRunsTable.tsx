import { useTranslation } from 'react-i18next'
import { StatusPill, Table, TableFrame, Td, Th, Tr, type PillTone } from '../../../../ui'
import { useFmt } from '../../../../lib/fmt'
import type { ConnectorSyncRun } from '../../api'
import { RUN_TONE } from '../../model'

/** The last 20 sync runs, newest first. */
export default function SyncRunsTable({ runs }: { runs: ConnectorSyncRun[] }) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <TableFrame maxHeight={480} footer={<span>{t('connectorDetail.history.count', { count: runs.length })}</span>}>
      <Table className="min-w-[760px]">
        <thead>
          <tr>
            <Th sticky>{t('connectorDetail.history.started')}</Th>
            <Th sticky>{t('connectorDetail.history.status')}</Th>
            <Th sticky numeric>
              {t('connectorDetail.history.fetched')}
            </Th>
            <Th sticky numeric>
              {t('connectorDetail.history.imported')}
            </Th>
            <Th sticky numeric>
              {t('connectorDetail.history.failed')}
            </Th>
            <Th sticky>{t('connectorDetail.history.duration')}</Th>
            <Th sticky>{t('connectorDetail.history.error')}</Th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const tone = RUN_TONE[r.status] ?? { tone: 'neutral' as PillTone }
            const seconds = r.completed_at
              ? Math.max(0, Math.round((Date.parse(r.completed_at) - Date.parse(r.started_at)) / 1000))
              : null
            return (
              <Tr key={r.id}>
                <Td className="whitespace-nowrap" title={f.dateTime(r.started_at)}>
                  {f.tableDateTime(r.started_at)}
                </Td>
                <Td>
                  <StatusPill tone={tone.tone} dot={tone.dot}>
                    {t(`connectorDetail.runStatus.${r.status}`, { defaultValue: r.status })}
                  </StatusPill>
                </Td>
                <Td numeric>{f.number(r.rows_fetched)}</Td>
                <Td numeric>{f.number(r.rows_imported)}</Td>
                <Td numeric className={r.rows_failed > 0 ? 'font-medium !text-[var(--status-danger)]' : ''}>
                  {f.number(r.rows_failed)}
                </Td>
                <Td muted className="whitespace-nowrap tabular-nums">
                  {seconds == null
                    ? '—'
                    : seconds < 120
                      ? t('connectorDetail.history.seconds', { count: seconds })
                      : t('connectorDetail.history.minutes', { count: Math.round(seconds / 60) })}
                </Td>
                <Td className="max-w-[280px] truncate !text-[var(--status-danger)]" title={r.error ?? undefined}>
                  {r.error ?? ''}
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </TableFrame>
  )
}
