import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CalendarClock, Lock, Quote } from 'lucide-react'
import { EmptyState, StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ReportDetail, SectionDto } from '../api'
import { SECTION_TONE, chapterRepeatsTitle, isFrozen } from '../present'
import SectionEditor, { type SectionEditorHandle } from '../components/SectionEditor'
import { SectionActions } from '../components/SectionWorkflow'

/** The strip across a frozen document: which version, its hash, and why nothing can be typed. */
function SealedRibbon({ d }: { d: ReportDetail }) {
  const { t } = useTranslation()
  const v =
    d.versions.find((x) => x.state === 'candidate' || x.state === 'locked') ??
    d.versions.find((x) => x.state === 'published') ??
    null
  const state = d.report.state as 'pending_signoff' | 'locked' | 'published'
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border-default)] px-6 py-3 sm:px-10">
      <span className="inline-flex items-center gap-1.5 text-small font-medium text-[var(--text-primary)]">
        <Lock className="h-3.5 w-3.5" aria-hidden />
        {t(`reports.builder.sealed.${state}`, { label: v?.label ?? '' })}
      </span>
      {v && (
        <code className="font-mono text-caption text-[var(--text-tertiary)]" title={v.contentHash}>
          {t('reports.builder.sealedHash', { hash: v.contentHash.slice(0, 16) })}
        </code>
      )}
      <span className="basis-full text-caption text-[var(--text-secondary)]">
        {t(`reports.builder.frozenBanner.${state}`)}
      </span>
    </div>
  )
}

/**
 * The document canvas: the open section typeset as it will read — chapter,
 * heading, who owns it, the text with its data chips — and the section's
 * workflow at the foot. A frozen report gets a sealed, read-only surface.
 */
const DocumentCanvas = forwardRef<
  SectionEditorHandle,
  {
    d: ReportDetail
    section: SectionDto | null
    onEditingChange: (editing: boolean) => void
    className?: string
  }
>(function DocumentCanvas({ d, section, onEditingChange, className = '' }, editor) {
  const { t } = useTranslation()
  const f = useFmt()
  const frozen = isFrozen(d.report.state)
  const editorRef = typeof editor === 'function' ? null : editor
  const cited = section ? d.citations.filter((c) => c.sectionId === section.id).length : 0

  return (
    <article
      aria-label={t('reports.builder.body')}
      className={`min-w-0 overflow-hidden rounded-[var(--radius-xl)] ${frozen ? 'border border-[var(--border-default)] bg-[var(--bg-secondary)]' : 'surface-paper'} ${className}`}
    >
      {frozen && <SealedRibbon d={d} />}
      <div className="px-6 py-8 sm:px-10 lg:py-12">
        {!section ? (
          <EmptyState
            art="setup"
            title={t('reports.builder.noSectionTitle')}
            body={t('reports.builder.noSectionBody')}
          />
        ) : (
          <div className="mx-auto max-w-measure" lang={d.report.language === 'zh' ? 'zh-CN' : 'en'}>
            {!chapterRepeatsTitle(section.chapter, [section.title]) && (
              <div className="mb-1 text-small text-[var(--text-tertiary)]">{section.chapter}</div>
            )}
            <h2 className="type-h1 text-[var(--text-primary)] text-balance" data-testid="section-title">
              <span className="mr-2 tabular-nums text-[var(--text-tertiary)]">{section.number}</span>
              {section.title}
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-subtle)] pb-5 text-caption text-[var(--text-tertiary)]">
              <StatusPill size="sm" tone={SECTION_TONE[section.status]}>
                {t(`reports.sectionStatus.${section.status}`)}
              </StatusPill>
              {section.stale && (
                <StatusPill size="sm" tone="warning" icon={<AlertTriangle />}>
                  {t('reports.section.staleFlag')}
                </StatusPill>
              )}
              <span>
                {t('reports.section.people', {
                  owner: section.ownerName ?? t('reports.section.unassigned'),
                  reviewer: section.reviewerName ?? t('reports.section.unassigned'),
                })}
              </span>
              {section.dueDate && (
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                  {t('reports.section.due', { date: f.date(section.dueDate) })}
                </span>
              )}
              {cited > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Quote className="h-3.5 w-3.5" aria-hidden />
                  {t('reports.section.citedCount', { count: cited })}
                </span>
              )}
            </div>
            <div className="mt-6">
              {d.me.canSeeDrafts ? (
                <>
                  <SectionEditor
                    key={section.id}
                    ref={editor}
                    reportId={d.report.id}
                    section={section}
                    citations={d.citations}
                    language={d.report.language}
                    onEditingChange={onEditingChange}
                  />
                  {!frozen && (
                    <SectionActions
                      reportId={d.report.id}
                      section={section}
                      beforeAction={async () => {
                        await editorRef?.current?.finish()
                      }}
                    />
                  )}
                </>
              ) : (
                <EmptyState
                  density="compact"
                  art={false}
                  title={t('reports.builder.versionsOnlyTitle')}
                  body={t('reports.builder.versionsOnlyBody')}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  )
})

export default DocumentCanvas
