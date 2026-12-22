import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { FileText, X, Plug, AlertCircle, Paperclip, ExternalLink } from 'lucide-react'
import { nexus } from '../../lib/api/collection'
import { useFmt } from '../../lib/fmt'
import AiExtractionPanel from './AiExtractionPanel'
import { listItemMotion } from '../../ui/motion'
import { FileDropZone, notify } from '../../ui'
import { EVIDENCE_ACCEPT, recordedEvidenceLabel } from './persist'
import type { ValueEntryState } from './useValueEntry'

/** A file uploaded in the last minute: AI extraction starts for it without being asked. */
const justUploaded = (uploadedAt: string) => {
  const at = Date.parse(uploadedAt)
  return Number.isFinite(at) && Date.now() - at < 60_000
}

/**
 * Evidence — required for Manual and Calculator answers before submit.
 * Drop or pick files; each upload anchors the current value (hash-chained
 * snapshot) and starts AI extraction of the value (numeric answers, when AI
 * is available). Errors render inline, next to the zone.
 */
export default function EvidenceBlock({ entry, compact = false }: { entry: ValueEntryState; compact?: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const { evidence, recorded, uploading, evidenceError: err, locked, needsEvidence, question } = entry

  const uploadedIds = new Set(evidence.map((e) => e.id))
  const legacy = recorded.filter((id) => !uploadedIds.has(id))
  const empty = evidence.length === 0 && legacy.length === 0
  const required = needsEvidence && empty && !locked
  const errId = `ev-err-${question.id}`

  const errorText = (() => {
    if (!err) return null
    switch (err.kind) {
      case 'required':
        return t('entry.evidence.required')
      case 'type':
        return t('entry.evidence.badType', { type: err.type })
      case 'size':
        return t('entry.evidence.tooLarge', { size: err.mb })
      case 'failed':
        return err.message
    }
  })()

  return (
    <section aria-labelledby={`ev-h-${question.id}`} data-entry-section="evidence">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h4
          id={`ev-h-${question.id}`}
          className="text-small font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
        >
          <Paperclip className="w-3.5 h-3.5 text-[var(--text-tertiary)]" aria-hidden />
          {t('entry.evidence.title')}
          {needsEvidence && !locked && (
            <span className="text-caption font-normal text-[var(--text-tertiary)]">
              · {t('entry.evidence.requiredTag')}
            </span>
          )}
        </h4>
      </div>

      {!locked && (
        <FileDropZone
          layout="row"
          size={compact ? 'sm' : 'md'}
          multiple
          accept={EVIDENCE_ACCEPT}
          busy={uploading}
          invalid={!!err && err.kind !== 'failed'}
          onFiles={(files) => void entry.uploadFiles(files)}
          title={
            uploading
              ? t('entry.evidence.uploading')
              : empty
                ? t('entry.evidence.drop')
                : t('entry.evidence.addAnother')
          }
          hint={t('entry.evidence.formats')}
          aria-describedby={errorText ? errId : undefined}
          data-entry-error={errorText && err?.kind !== 'failed' ? '' : undefined}
        />
      )}

      {errorText && (
        <p id={errId} role="alert" className="mt-1.5 text-caption text-[var(--status-danger)] flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 mt-px flex-shrink-0" aria-hidden />
          <span>{errorText}</span>
        </p>
      )}
      {!errorText && required && (
        <p className="mt-1.5 text-caption text-[var(--text-tertiary)]">{t('entry.evidence.hint')}</p>
      )}

      {(evidence.length > 0 || legacy.length > 0) && (
        <ul className="mt-2 space-y-1.5">
          <AnimatePresence initial={false}>
            {evidence.map((e) => (
              <motion.li
                key={e.id}
                layout
                {...listItemMotion}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-primary)]"
              >
                <div className="flex items-center gap-2.5 px-3 py-2">
                  <FileText className="w-4 h-4 text-[var(--color-brand)] flex-shrink-0" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="text-small font-medium text-[var(--text-primary)] truncate" title={e.filename}>
                      {e.filename}
                    </div>
                    <div className="text-caption text-[var(--text-tertiary)] tabular-nums">
                      {e.file_size < 1024
                        ? `${f.number(e.file_size)} B`
                        : e.file_size < 1024 * 1024
                          ? `${f.number(e.file_size / 1024, { maxFraction: 1 })} KB`
                          : `${f.number(e.file_size / 1024 / 1024, { maxFraction: 1 })} MB`}{' '}
                      · <span className="font-mono">{e.file_hash.slice(0, 8)}…</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      nexus.openEvidence(e.id).catch(() => notify.error(t('entry.evidence.openFailed')))
                    }}
                    className="h-8 px-2 inline-flex items-center gap-1 rounded-[var(--radius-sm)] text-caption font-semibold text-[var(--color-brand-strong)] hover:bg-[var(--color-brand-soft)]"
                  >
                    {t('entry.evidence.open')} <ExternalLink className="w-3 h-3" aria-hidden />
                  </button>
                  {!locked && (
                    <button
                      type="button"
                      onClick={() => void entry.removeEvidence(e.id)}
                      className="w-8 h-8 rounded-[var(--radius-sm)] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)]"
                      aria-label={t('entry.evidence.remove', { file: e.filename })}
                    >
                      <X className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  )}
                </div>
                {!locked && !entry.narrative && (
                  <div className="px-3 pb-2.5 empty:hidden">
                    <AiExtractionPanel
                      evidenceId={e.id}
                      filename={e.filename}
                      questionnaireItemId={question.id}
                      expectedUnit={question.unit ?? undefined}
                      lineItemHint={question.line_item}
                      onAccept={(x, meta) => entry.acceptExtraction(e.filename, x, meta)}
                      disabled={entry.submitting}
                      autoStart={justUploaded(e.uploaded_at)}
                    />
                  </div>
                )}
              </motion.li>
            ))}
            {legacy.map((id) => {
              const { name, connector } = recordedEvidenceLabel(id)
              return (
                <motion.li
                  key={id}
                  layout
                  {...listItemMotion}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-primary)]"
                >
                  <div className="flex items-center gap-2.5 px-3 py-2">
                    {connector ? (
                      <Plug className="w-4 h-4 text-[var(--color-brand)] flex-shrink-0" aria-hidden />
                    ) : (
                      <FileText className="w-4 h-4 text-[var(--text-tertiary)] flex-shrink-0" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-small font-medium text-[var(--text-primary)] truncate">{name}</div>
                      <div className="text-caption text-[var(--text-tertiary)]">
                        {connector ? t('entry.evidence.receipt') : t('entry.evidence.onRecord')}
                      </div>
                    </div>
                    {!locked && !connector && (
                      <button
                        type="button"
                        onClick={() => void entry.removeEvidence(id)}
                        className="w-8 h-8 rounded-[var(--radius-sm)] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)]"
                        aria-label={t('entry.evidence.remove', { file: name })}
                      >
                        <X className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                </motion.li>
              )
            })}
          </AnimatePresence>
        </ul>
      )}

      {locked && empty && <p className="text-caption text-[var(--text-tertiary)]">{t('entry.evidence.none')}</p>}
    </section>
  )
}
