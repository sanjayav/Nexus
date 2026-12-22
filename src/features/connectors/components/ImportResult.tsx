import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import { SealCheck, Table, Td, Th } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ConnectorImportResult } from '../api'

/** Outcome of one import: counts first, then the rows the server refused and why. */
export default function ImportResult({ result }: { result: ConnectorImportResult }) {
  const { t } = useTranslation()
  const f = useFmt()
  const clean = result.failed === 0
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        {clean ? (
          <SealCheck size={28} />
        ) : (
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[var(--status-warning-soft)]">
            <AlertTriangle className="h-4 w-4 text-[var(--status-warning)]" aria-hidden />
          </span>
        )}
        <div>
          <p className="type-h3 text-[var(--text-primary)]">
            {clean ? t('connectorsPage.importComplete') : t('connectorsPage.csv.importPartial')}
          </p>
          <p className="mt-0.5 text-small tabular-nums text-[var(--text-secondary)]">
            {t('connectorsPage.importSummary', {
              imported: f.number(result.imported),
              failed: f.number(result.failed),
              total: f.number(result.total),
            })}
          </p>
          <p className="mt-1 text-caption text-[var(--text-tertiary)]">{t('connectorsPage.csv.draftNote')}</p>
        </div>
      </div>
      {result.errors.length > 0 && (
        <div className="max-h-72 overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
          <Table>
            <thead>
              <tr>
                <Th sticky numeric className="w-20">
                  {t('connectorsPage.errorTable.row')}
                </Th>
                <Th sticky>{t('connectorsPage.errorTable.error')}</Th>
              </tr>
            </thead>
            <tbody>
              {result.errors.map((e, i) => (
                <tr key={i}>
                  <Td numeric className="font-mono">
                    {e.row}
                  </Td>
                  <Td className="!text-[var(--status-danger)]">{e.error}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  )
}
