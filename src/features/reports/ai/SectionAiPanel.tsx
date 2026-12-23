import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../../lib/http/client'
import { Button, Check, Textarea, notify } from '../../../ui'
import AiGate from '../../../components/ai/AiGate'
import { DraftPreview } from '../../../components/ai/ProposalReview'
import { useAiFeature } from '../../../components/ai/availability'
import { useDeclareAiSelection } from '../../../components/ai/pageSelection'
import { useDraftProposal } from '../../../components/ai/useDraftProposal'
import type { ReportDetail, SectionDto } from '../api'
import { draftFramework, insertErrorMessage, useInsertDraft, useSectionProvenance } from './insert'

/**
 * AI 撰写 for the open report section: draft the section from the approved
 * values of the report's year, read it with its cited figures and unmatched
 * numerals, then insert it. Insertion goes through the server (the report
 * lifecycle saves the section, cited values become report citations, the
 * blocks are recorded as AI-generated), so the label stays with the text.
 *
 * `editing` is true while the user has the section open in the editor: the
 * draft is then inserted only after they finish, so their unsaved text is
 * never overwritten by a server-side change.
 */
export default function SectionAiPanel({
  d,
  section,
  editing,
}: {
  d: ReportDetail
  section: SectionDto | null
  editing: boolean
}) {
  const { t } = useTranslation()
  const feature = useAiFeature('generate')
  const draft = useDraftProposal({ onGate: feature.refuse })
  const insert = useInsertDraft(d.report.id)
  const provenance = useSectionProvenance(section?.id ?? null, feature.status !== 'off')
  const [instruction, setInstruction] = useState('')
  const [checked, setChecked] = useState(false)
  useDeclareAiSelection(
    section
      ? { kind: 'report_section', id: section.id, label: `${section.number} ${section.title}`, reportId: d.report.id }
      : null,
  )

  if (feature.status === 'off' && feature.reason) return <AiGate reason={feature.reason} variant="inline" />
  if (!section) return <p className="text-small text-[var(--text-tertiary)]">{t('aiReport.section.none')}</p>

  const canEdit = section.can.edit
  const p = draft.proposal
  const flagged = p?.draft.numerals.unverified.length ?? 0
  const aiBlocks = provenance.data?.blocks.length ?? 0

  const generate = () => {
    setChecked(false)
    insert.reset()
    void draft.request({
      action: 'draft',
      section: section.title.slice(0, 200),
      framework: draftFramework(d.report.frameworkId),
      reportingYear: d.report.year,
      // The section is written in the report's language, whatever language the user works in.
      outputLanguage: d.report.language,
      ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
    })
  }

  const place = () => {
    if (!p?.draft.draftId) return
    insert.mutate(
      { draftId: p.draft.draftId, sectionId: section.id, baseRevision: section.revision },
      {
        onSuccess: () => {
          notify.success(t('aiReport.insert.done'))
          draft.reset()
          setInstruction('')
        },
      },
    )
  }

  return (
    <div className="space-y-4" data-testid="section-ai">
      <div>
        <h3 className="text-small font-semibold text-[var(--text-primary)]">{t('aiReport.section.title')}</h3>
        <p className="mt-1 text-caption text-[var(--text-secondary)]">
          {t('aiReport.section.body', { year: d.report.year })}
        </p>
      </div>

      {!canEdit ? (
        <p className="text-caption text-[var(--text-tertiary)]">{t('aiReport.section.readOnly')}</p>
      ) : (
        draft.status !== 'review' && (
          <div className="space-y-2">
            <Textarea
              label={t('aiReport.section.instruction')}
              rows={2}
              maxLength={1000}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={t('aiReport.section.instructionPlaceholder')}
              disabled={draft.status === 'drafting'}
            />
            <div className="flex items-center gap-2">
              <Button onClick={generate} loading={draft.status === 'drafting'} disabled={draft.status === 'drafting'}>
                {draft.status === 'drafting' ? t('aiReport.buttons.drafting') : t('aiReport.buttons.draft')}
              </Button>
              {draft.status === 'drafting' && (
                <Button variant="ghost" onClick={draft.reset}>
                  {t('aiReport.section.cancel')}
                </Button>
              )}
            </div>
            {draft.status === 'error' && (
              <p role="alert" className="text-caption text-[var(--status-danger)]">
                {errorMessage(draft.error) || t('aiReport.errors.generateFailed')}
              </p>
            )}
          </div>
        )
      )}

      {draft.status === 'review' && p && (
        <DraftPreview
          draft={p.draft}
          meta={p.meta}
          grounding={p.draft.grounding}
          footer={
            <div className="w-full space-y-2">
              {flagged > 0 && (
                <label className="flex items-start gap-2 text-caption text-[var(--text-primary)]">
                  <Check
                    variant="bare"
                    className="mt-0.5"
                    checked={checked}
                    onChange={setChecked}
                    label={t('aiReport.insert.confirmFlagged', { count: flagged })}
                  />
                  <span>{t('aiReport.insert.confirmFlagged', { count: flagged })}</span>
                </label>
              )}
              {editing && (
                <p className="text-caption text-[var(--text-secondary)]">{t('aiReport.insert.finishEditing')}</p>
              )}
              {!p.draft.draftId && (
                <p className="text-caption text-[var(--text-secondary)]">{t('aiReport.insert.notStored')}</p>
              )}
              {insert.isError && (
                <p role="alert" className="text-caption text-[var(--status-danger)]">
                  {insertErrorMessage(insert.error, t)}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  onClick={place}
                  loading={insert.isPending}
                  disabled={insert.isPending || editing || !p.draft.draftId || (flagged > 0 && !checked)}
                >
                  {t('aiReport.insert.intoSection')}
                </Button>
                <Button variant="ghost" onClick={draft.reset} disabled={insert.isPending}>
                  {t('aiReport.insert.discard')}
                </Button>
              </div>
            </div>
          }
        />
      )}

      {aiBlocks > 0 && provenance.data && (
        <p
          className="border-t border-[var(--border-subtle)] pt-3 text-caption text-[var(--text-secondary)]"
          data-testid="section-ai-provenance"
        >
          {t('aiReport.section.provenance', { count: aiBlocks, label: provenance.data.ai_label })}
        </p>
      )}
    </div>
  )
}
