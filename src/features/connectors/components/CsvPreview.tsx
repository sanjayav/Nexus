import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import { Table, Td, Th } from '../../../ui'
import type { ConnectorTemplate } from '../api'

export interface ParsedFile {
  fileName: string
  headers: string[]
  rows: Record<string, string>[]
}

const PREVIEW_ROWS = 10

/** First rows of the file, each column annotated with the Nexus field the template maps it to. */
export default function CsvPreview({ file, template }: { file: ParsedFile; template: ConnectorTemplate }) {
  const { t } = useTranslation()
  const targetFor = (header: string) => Object.entries(template.mapping).find(([, src]) => src === header)?.[0]
  const missing = template.required_columns.filter((c) => !file.headers.includes(c))

  return (
    <div className="space-y-3">
      {missing.length > 0 && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-line)] bg-[var(--status-warning-soft)] px-3 py-2.5 text-small text-[var(--status-warning)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
          <span>{t('connectorsPage.csv.missingColumns', { columns: missing.join(', ') })}</span>
        </p>
      )}
      <div className="max-h-[340px] overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
        <Table>
          <caption className="sr-only">
            {t('connectorsPage.csv.previewCaption', { count: Math.min(PREVIEW_ROWS, file.rows.length) })}
          </caption>
          <thead>
            <tr>
              {file.headers.map((h) => {
                const target = targetFor(h)
                return (
                  <Th key={h} sticky>
                    <span className="block font-mono text-caption text-[var(--text-secondary)]">{h}</span>
                    {target && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-caption font-normal text-[var(--color-brand)]">
                        <ArrowRight className="h-3 w-3" aria-hidden />
                        <span className="sr-only">{t('connectorsPage.csv.mapsTo')}</span>
                        {target}
                      </span>
                    )}
                  </Th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {file.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
              <tr key={i}>
                {file.headers.map((h) => (
                  <Td key={h} className="whitespace-nowrap font-mono text-caption">
                    {r[h] ?? ''}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  )
}
