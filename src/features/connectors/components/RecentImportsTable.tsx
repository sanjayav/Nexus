import { useTranslation } from 'react-i18next'
import { StatusPill, Table, TableFrame, Td, Th, Tr, type PillTone } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ConnectorImportSummary } from '../api'
import { IMPORT_TONE } from '../model'

/** CSV import history (newest first), with the per-file row counts. */
export default function RecentImportsTable({ imports }: { imports: ConnectorImportSummary[] }) {
  const { t } = useTranslation()
  const f = useFmt()
  const imported = imports.reduce((s, i) => s + i.rows_imported, 0)
  return (
    <TableFrame
      maxHeight={480}
      footer={
        <>
          <span>{t('connectorsPage.recent.count', { count: imports.length })}</span>
          <span className="tabular-nums">
            {t('connectorsPage.recent.totalRows', { count: imported, value: f.number(imported) })}
          </span>
        </>
      }
    >
      <Table className="min-w-[720px]">
        <thead>
          <tr>
            <Th sticky>{t('connectorsPage.recent.file')}</Th>
            <Th sticky>{t('connectorsPage.recent.template')}</Th>
            <Th sticky numeric>
              {t('connectorsPage.recent.imported')}
            </Th>
            <Th sticky numeric>
              {t('connectorsPage.recent.failed')}
            </Th>
            <Th sticky>{t('connectorsPage.recent.status')}</Th>
            <Th sticky>{t('connectorsPage.recent.by')}</Th>
            <Th sticky>{t('connectorsPage.recent.when')}</Th>
          </tr>
        </thead>
        <tbody>
          {imports.map((im) => {
            const tone = IMPORT_TONE[im.status] ?? { tone: 'neutral' as PillTone }
            return (
              <Tr key={im.id}>
                <Td className="max-w-[260px] truncate font-mono text-caption" title={im.file_name}>
                  {im.file_name}
                </Td>
                <Td muted className="max-w-[220px] truncate">
                  {im.template_name ?? '—'}
                </Td>
                <Td numeric>
                  {f.number(im.rows_imported)}
                  <span className="text-[var(--text-tertiary)]"> / {f.number(im.rows_total)}</span>
                </Td>
                <Td numeric className={im.rows_failed > 0 ? 'font-medium !text-[var(--status-danger)]' : ''}>
                  {f.number(im.rows_failed)}
                </Td>
                <Td>
                  <StatusPill tone={tone.tone} dot={tone.dot}>
                    {t(`connectorsPage.importStatus.${im.status}`, { defaultValue: im.status })}
                  </StatusPill>
                </Td>
                <Td muted className="whitespace-nowrap">
                  {im.imported_by_name ?? '—'}
                </Td>
                <Td muted className="whitespace-nowrap" title={f.dateTime(im.created_at)}>
                  {f.relative(im.created_at)}
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </TableFrame>
  )
}
