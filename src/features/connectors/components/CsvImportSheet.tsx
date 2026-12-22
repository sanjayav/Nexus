import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, FileUp } from 'lucide-react'
import { Banner, Button, SideSheet, SkeletonCard, notify } from '../../../ui'
import { readCsvFile } from '../../../lib/csv'
import { errorMessage } from '../../../lib/http/client'
import type { ConnectorImportResult, ConnectorTemplate } from '../api'
import { CSV_SOURCES, type SourceKey } from '../model'
import { useConnectorTemplates, useImportCsv } from '../queries'
import CsvPreview, { type ParsedFile } from './CsvPreview'
import { FileDrop, SourcePicker, TemplatePicker } from './CsvSteps'
import ImportResult from './ImportResult'

/** Rows the browser parses and sends in one import. */
const MAX_ROWS = 5000
/** After this long the sheet says the import keeps running if you close it. */
const SLOW_HINT_MS = 15_000

/**
 * CSV import: source → mapping template → file (preview with the mapping) →
 * result. Imported rows land as draft activity data for review.
 */
export default function CsvImportSheet({
  initialSource,
  onClose,
}: {
  initialSource: SourceKey | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const templates = useConnectorTemplates()
  const importCsv = useImportCsv()
  const [source, setSource] = useState<SourceKey | null>(initialSource)
  const [template, setTemplate] = useState<ConnectorTemplate | null>(null)
  const [file, setFile] = useState<ParsedFile | null>(null)
  const [parseError, setParseError] = useState<string | null>(null)
  const [result, setResult] = useState<ConnectorImportResult | null>(null)
  const [slow, setSlow] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!importCsv.isPending) return
    const timer = setTimeout(() => setSlow(true), SLOW_HINT_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [importCsv.isPending])

  // Leaving the sheet stops waiting for an in-flight import (the server job carries on).
  useEffect(() => () => abortRef.current?.abort(), [])

  const sourceName = (key: SourceKey) => {
    const s = CSV_SOURCES.find((x) => x.key === key)
    return s ? (s.nameKey ? t(s.nameKey) : s.name) : key
  }

  const onFile = (f: File) => {
    setParseError(null)
    setResult(null)
    readCsvFile(f).then(
      (parsed) => {
        if (parsed.error) setParseError(parsed.error)
        else setFile({ fileName: f.name, headers: parsed.headers, rows: parsed.rows.slice(0, MAX_ROWS) })
      },
      (err: unknown) => setParseError(errorMessage(err)),
    )
  }

  const runImport = async () => {
    if (!template || !file) return
    abortRef.current = new AbortController()
    try {
      setResult(
        await importCsv.mutateAsync({
          templateId: template.id,
          fileName: file.fileName,
          rows: file.rows,
          signal: abortRef.current.signal,
        }),
      )
    } catch {
      // Shown via importCsv.error; an abort (stop waiting) is not an error.
    } finally {
      abortRef.current = null
    }
  }

  const stopWaiting = () => {
    abortRef.current?.abort()
    importCsv.reset()
    notify.info(t('connectorsPage.csv.stoppedWaiting'))
  }

  const back = () => {
    if (result || file || parseError) resetFile()
    else if (template) setTemplate(null)
    else setSource(null)
  }
  const resetFile = () => {
    setFile(null)
    setParseError(null)
    setResult(null)
    importCsv.reset()
  }

  const step = result ? 4 : template ? 3 : source ? 2 : 1
  const pending = importCsv.isPending
  const trail = [source && sourceName(source), template?.name].filter(Boolean).join(' / ')

  return (
    <SideSheet
      open
      onClose={onClose}
      width={760}
      title={t('connectorsPage.csv.sheetTitle')}
      description={t('connectorsPage.csv.stepOf', { step: Math.min(step, 3), total: 3 }) + (trail ? ` · ${trail}` : '')}
      footer={
        <>
          {step > 1 && !pending && (
            <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={back} className="mr-auto">
              {result ? t('connectorsPage.csv.another') : t('connectorsPage.csv.back')}
            </Button>
          )}
          {pending ? (
            <Button variant="secondary" onClick={stopWaiting}>
              {t('connectorsPage.csv.stopWaiting')}
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              {result ? t('connectorsPage.csv.done') : t('connectorsPage.cancel')}
            </Button>
          )}
          {step === 3 && (
            <Button
              icon={<FileUp className="h-4 w-4" />}
              loading={pending}
              disabled={!file}
              onClick={() => void runImport()}
            >
              {file
                ? t('connectorsPage.importRows', { count: file.rows.length })
                : t('connectorsPage.csv.importDisabled')}
            </Button>
          )}
        </>
      }
    >
      {step === 1 && (
        <SourcePicker
          templates={templates.data}
          loading={templates.isPending}
          sourceName={sourceName}
          onPick={setSource}
        />
      )}
      {step === 2 &&
        source &&
        (templates.isPending ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : templates.error ? (
          <Banner
            tone="danger"
            title={t('connectorsPage.errors.loadTemplates')}
            action={
              <Button size="xs" variant="secondary" onClick={() => void templates.refetch()}>
                {t('connectorsPage.retry')}
              </Button>
            }
          >
            {errorMessage(templates.error)}
          </Banner>
        ) : (
          <TemplatePicker templates={templates.data.filter((x) => x.source === source)} onPick={setTemplate} />
        ))}
      {step === 3 && template && (
        <div className="space-y-5">
          <FileDrop
            template={template}
            fileName={file?.fileName ?? null}
            rowCount={file?.rows.length ?? 0}
            onFile={onFile}
            disabled={pending}
          />
          {parseError && (
            <Banner tone="danger" title={t('connectorsPage.csv.parseFailed')}>
              {parseError}
            </Banner>
          )}
          {importCsv.error != null && (
            <Banner tone="danger" title={t('connectorsPage.errors.importFailed')}>
              {errorMessage(importCsv.error)}
            </Banner>
          )}
          {pending && slow && (
            <Banner tone="info" live>
              {t('connectorsPage.toast.importSlow')}
            </Banner>
          )}
          {file && <CsvPreview file={file} template={template} />}
        </div>
      )}
      {step === 4 && result && <ImportResult result={result} />}
    </SideSheet>
  )
}
