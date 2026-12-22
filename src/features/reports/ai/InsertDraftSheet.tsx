import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { AiDraftResponse } from '../../../lib/api/ai'
import { Button, Check, Select, SideSheet, SkeletonText, notify } from '../../../ui'
import { isFrozen } from '../present'
import { useReportDetail, useReportList } from '../queries'
import { insertErrorMessage, useInsertDraft } from './insert'

/**
 * Where an AI draft goes: pick the report and the section, then insert. The
 * server appends the text to the section as AI-labelled blocks and turns the
 * cited values into report citations. Sections the user may not edit are not
 * offered; a draft with unmatched numerals needs an explicit confirmation.
 */
export default function InsertDraftSheet({
  open,
  onClose,
  draft,
}: {
  open: boolean
  onClose: () => void
  draft: AiDraftResponse
}) {
  const { t } = useTranslation()
  const list = useReportList()
  const reports = useMemo(() => (list.data?.reports ?? []).filter((r) => !isFrozen(r.state)), [list.data])
  const [reportId, setReportId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [checked, setChecked] = useState(false)
  const chosenReport = reportId || reports.at(0)?.id || ''
  const detail = useReportDetail(open ? chosenReport : '')
  const sections = useMemo(() => (detail.data?.sections ?? []).filter((s) => s.can.edit), [detail.data])
  const section = sections.find((s) => s.id === sectionId) ?? sections.at(0) ?? null
  const insert = useInsertDraft(chosenReport)
  const flagged = draft.numerals.unverified.length
  const { reset } = insert

  useEffect(() => {
    if (open) {
      setChecked(false)
      reset()
    }
  }, [open, reset])

  const place = () => {
    if (!draft.draftId || !section) return
    insert.mutate(
      { draftId: draft.draftId, sectionId: section.id, baseRevision: section.revision },
      {
        onSuccess: () => {
          notify.success(t('aiReport.insert.done'), {
            description: t('aiReport.insert.doneBody', { section: `${section.number} ${section.title}` }),
          })
          onClose()
        },
      },
    )
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={insert.isPending}
      title={t('aiReport.insert.title')}
      description={t('aiReport.insert.body')}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={insert.isPending}>
            {t('aiReport.insert.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={place}
            loading={insert.isPending}
            disabled={insert.isPending || !section || !draft.draftId || (flagged > 0 && !checked)}
          >
            {t('aiReport.insert.confirm')}
          </Button>
        </div>
      }
    >
      {list.isPending ? (
        <SkeletonText lines={3} />
      ) : reports.length === 0 ? (
        <div>
          <p className="text-small text-[var(--text-secondary)]">{t('aiReport.insert.noReports')}</p>
          <Link to="/reports" className="mt-2 inline-block text-small text-[var(--text-link)] hover:underline">
            {t('aiReport.insert.openReports')}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <Select
            label={t('aiReport.insert.report')}
            value={chosenReport}
            onChange={(e) => {
              setReportId(e.target.value)
              setSectionId('')
            }}
            options={reports.map((r) => ({ value: r.id, label: `${r.title} · ${r.year}` }))}
          />
          {detail.isPending ? (
            <SkeletonText lines={2} />
          ) : sections.length === 0 ? (
            <p className="text-small text-[var(--text-secondary)]">{t('aiReport.insert.noSections')}</p>
          ) : (
            <Select
              label={t('aiReport.insert.section')}
              value={section?.id ?? ''}
              onChange={(e) => setSectionId(e.target.value)}
              options={sections.map((s) => ({ value: s.id, label: `${s.number} ${s.title}` }))}
              hint={t('aiReport.insert.sectionHint')}
            />
          )}
          {flagged > 0 && (
            <label className="flex items-start gap-2 text-small text-[var(--text-primary)]">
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
          {insert.isError && (
            <p role="alert" className="text-small text-[var(--status-danger)]">
              {insertErrorMessage(insert.error, t)}
            </p>
          )}
        </div>
      )}
    </SideSheet>
  )
}
