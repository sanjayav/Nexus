import { useTranslation } from 'react-i18next'
import { ChevronRight, UploadCloud } from 'lucide-react'
import { Badge, EmptyState, FileDropZone, IconTile } from '../../../ui'
import type { ConnectorTemplate } from '../api'
import { CSV_SOURCES, type SourceKey } from '../model'

const OPTION =
  'group flex w-full min-w-0 items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-left transition-[border-color,background-color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]'

/** Step 1: which system the export comes from. */
export function SourcePicker({
  templates,
  loading,
  sourceName,
  onPick,
}: {
  templates: ConnectorTemplate[] | undefined
  loading: boolean
  sourceName: (k: SourceKey) => string
  onPick: (k: SourceKey) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      <p className="text-small text-[var(--text-secondary)]">{t('connectorsPage.csv.pickSource')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {CSV_SOURCES.map((s) => {
          const count = templates?.filter((x) => x.source === s.key).length ?? 0
          return (
            <button key={s.key} type="button" className={OPTION} onClick={() => onPick(s.key)}>
              <IconTile icon={s.icon} />
              <span className="min-w-0 flex-1">
                <span className="block text-small font-medium text-[var(--text-primary)]">{sourceName(s.key)}</span>
                <span className="mt-0.5 block text-caption text-[var(--text-secondary)]">
                  {t(`connectorsPage.sources.${s.key}.subtitle`)}
                </span>
                <span className="mt-2 block text-caption tabular-nums text-[var(--text-tertiary)]">
                  {loading ? t('connectorsPage.templatesLoading') : t('connectorsPage.templatesCount', { count })}
                </span>
              </span>
              <ChevronRight
                className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-quaternary)] transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Step 2: the mapping template, with the columns the file must contain. */
export function TemplatePicker({
  templates,
  onPick,
}: {
  templates: ConnectorTemplate[]
  onPick: (tpl: ConnectorTemplate) => void
}) {
  const { t } = useTranslation()
  if (templates.length === 0) {
    return (
      <EmptyState
        art="noData"
        density="compact"
        title={t('connectorsPage.noTemplates')}
        body={t('connectorsPage.csv.noTemplatesBody')}
      />
    )
  }
  return (
    <div className="space-y-3">
      <p className="text-small text-[var(--text-secondary)]">{t('connectorsPage.csv.pickTemplate')}</p>
      {templates.map((tpl) => (
        <button key={tpl.id} type="button" className={OPTION} onClick={() => onPick(tpl)}>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-small font-medium text-[var(--text-primary)]">{tpl.name}</span>
              {tpl.scope !== null && <Badge variant="outline">{t('connectorsPage.scope', { scope: tpl.scope })}</Badge>}
            </span>
            {tpl.description && (
              <span className="mt-1 block text-caption text-[var(--text-secondary)]">{tpl.description}</span>
            )}
            <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-caption text-[var(--text-tertiary)]">{t('connectorsPage.requiredColumns')}</span>
              {tpl.required_columns.length === 0 ? (
                <span className="text-caption text-[var(--text-tertiary)]">{t('connectorsPage.userDefined')}</span>
              ) : (
                tpl.required_columns.map((c) => (
                  <code
                    key={c}
                    className="rounded-[var(--radius-xs)] bg-[var(--bg-secondary)] px-1.5 py-0.5 font-mono text-caption text-[var(--text-secondary)]"
                  >
                    {c}
                  </code>
                ))
              )}
            </span>
          </span>
          <ChevronRight
            className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-quaternary)] transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden
          />
        </button>
      ))}
    </div>
  )
}

/** Step 3: drop or choose the CSV export. */
export function FileDrop({
  template,
  fileName,
  rowCount,
  onFile,
  disabled,
}: {
  template: ConnectorTemplate
  fileName: string | null
  rowCount: number
  onFile: (f: File) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  return (
    <FileDropZone
      accept=".csv,text/csv"
      disabled={disabled}
      onFiles={(files) => onFile(files[0])}
      icon={<UploadCloud />}
      inputLabel={t('connectorsPage.chooseFile')}
      actionLabel={fileName ? t('connectorsPage.csv.replaceFile') : t('connectorsPage.chooseFile')}
      title={
        fileName ? (
          <>
            <span className="font-mono">{fileName}</span>
            <span className="font-normal text-[var(--text-tertiary)]">
              {' '}
              · {t('connectorsPage.rowsParsed', { count: rowCount })}
            </span>
          </>
        ) : (
          <span className="font-normal text-[var(--text-secondary)]">
            {t('connectorsPage.csv.dropHint', { template: template.name })}
          </span>
        )
      }
    />
  )
}
