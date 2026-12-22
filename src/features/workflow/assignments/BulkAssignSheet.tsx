import { useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Check, Users } from 'lucide-react'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { OrgEntity, OrgMember } from '../../../lib/api/org'
import { errorMessage } from '../../../lib/http/client'
import { sectionLabel } from '../../../components/value-entry/labels'
import { Button, Field, Select, SideSheet, SkeletonLines, controlClass } from '../../../ui'
import RaciFields, { type RaciValue } from '../components/RaciFields'
import { EMPTY_RACI } from './model'
import { Notice } from './pickers'
import { useBulkAssign } from './queries'

/** The server refuses more than this many items per call. */
const CAP = 500

/**
 * Hand whole framework sections to one person. Existing assignments are
 * skipped, never overwritten; the assignee gets one summary notification.
 */
export default function BulkAssignSheet({
  open,
  onClose,
  frameworkId,
  entities,
  members,
  questions,
  questionsLoading,
  departments,
}: {
  open: boolean
  onClose: () => void
  frameworkId: string
  entities: OrgEntity[]
  members: OrgMember[]
  questions: NexusQuestionnaireItem[] | null
  questionsLoading: boolean
  departments: string[]
}) {
  const { t } = useTranslation()
  const bulk = useBulkAssign()
  const [entityId, setEntityId] = useState('')
  const [memberId, setMemberId] = useState('')
  const [due, setDue] = useState('')
  const [sections, setSections] = useState<Set<string>>(() => new Set())
  const [raci, setRaci] = useState<RaciValue>(EMPTY_RACI)
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null)
  const { reset } = bulk

  useEffect(() => {
    if (!open) return
    setEntityId('')
    setMemberId('')
    setDue('')
    setSections(new Set())
    setRaci(EMPTY_RACI)
    setResult(null)
    reset()
  }, [open, reset])

  const items = useMemo(() => questions ?? [], [questions])
  const allSections = useMemo(() => [...new Set(items.map((q) => q.section).filter(Boolean))].sort(), [items])
  /** A section's own Chinese name, when its framework has one. */
  const sectionZh = useMemo(
    () => new Map(items.filter((q) => q.section_zh).map((q) => [q.section, q.section_zh])),
    [items],
  )
  const matched = useMemo(
    () => (sections.size === 0 ? items.length : items.filter((q) => q.section && sections.has(q.section)).length),
    [items, sections],
  )
  const tooMany = matched > CAP
  const member = members.find((m) => m.id === memberId)

  const toggle = (s: string) =>
    setSections((prev) => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })

  const submit = async () => {
    if (!member || tooMany) return
    try {
      const res = await bulk.mutateAsync({
        framework_id: frameworkId,
        entity_id: entityId || undefined,
        filter: sections.size > 0 ? { sections: [...sections] } : undefined,
        assignee_email: member.email,
        assignee_name: member.name,
        due_date: due || undefined,
        reviewer_user_id: raci.reviewerId,
        approver_user_id: raci.approverId,
        owning_department: raci.department.trim() || null,
      })
      setResult({ created: res.totalCreated, skipped: res.totalSkipped })
    } catch {
      // Shown inline below from bulk.error.
    }
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={bulk.isPending}
      width={540}
      title={t('assignments.bulk.title')}
      description={t('assignments.bulk.intro')}
      footer={
        result ? (
          <Button onClick={onClose}>{t('common.close')}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={bulk.isPending}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => void submit()}
              disabled={!member || tooMany}
              loading={bulk.isPending}
              icon={<Users className="h-4 w-4" />}
            >
              {t('assignments.bulk.assign')}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div
          className="rounded-[var(--radius-lg)] border border-[var(--status-success-line)] bg-[var(--status-success-soft)] p-4"
          role="status"
        >
          <div className="flex items-center gap-2 text-small font-medium text-[var(--status-success)]">
            <Check className="h-4 w-4" aria-hidden /> {t('assignments.bulk.done')}
          </div>
          <p className="mt-1 text-small text-[var(--text-secondary)]">
            <Trans
              i18nKey="assignments.bulk.result"
              count={result.created}
              values={{ count: result.created, skipped: result.skipped }}
              components={{ b: <strong className="font-medium text-[var(--text-primary)]" /> }}
            />
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <Select
            label={t('assignments.bulk.entity')}
            hint={t('assignments.bulk.entityHint')}
            value={entityId}
            onChange={(e) => setEntityId(e.target.value)}
            options={[
              { value: '', label: t('assignments.bulk.orgRoot') },
              ...entities.map((e) => ({ value: e.id, label: e.code ? `${e.name} (${e.code})` : e.name })),
            ]}
          />
          <Select
            label={t('assignments.bulk.assignee')}
            value={memberId}
            onChange={(e) => setMemberId(e.target.value)}
            aria-required
            options={[
              { value: '', label: t('assignments.bulk.pickPerson') },
              ...members.map((m) => ({ value: m.id, label: `${m.name} · ${m.email}` })),
            ]}
          />
          <Field label={t('assignments.bulk.dueDate')} hint={t('assignments.drawer.dueDefault')}>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={controlClass()} />
          </Field>

          <fieldset>
            <legend className="mb-1.5 text-small font-medium text-[var(--text-primary)]">
              {t('assignments.bulk.sectionsLabel')}
            </legend>
            <p className="mb-2 text-caption text-[var(--text-tertiary)]">
              {t('assignments.bulk.sections', { count: items.length })}
            </p>
            {questionsLoading ? (
              <SkeletonLines lines={2} />
            ) : questions === null ? (
              <Notice>{t('assignments.picker.unavailable')}</Notice>
            ) : (
              <div className="flex max-h-[168px] flex-wrap gap-1.5 overflow-y-auto">
                {allSections.map((sec) => {
                  const on = sections.has(sec)
                  return (
                    <button
                      key={sec}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(sec)}
                      className={`chip h-8 px-3 ${on ? 'chip-active' : ''}`}
                    >
                      {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                      {sectionLabel(t, sec, sectionZh.get(sec))}
                    </button>
                  )
                })}
                {allSections.length === 0 && (
                  <span className="text-caption text-[var(--text-tertiary)]">{t('assignments.bulk.noSections')}</span>
                )}
              </div>
            )}
          </fieldset>

          <RaciFields
            members={members}
            assigneeUserId={member?.userId ?? null}
            value={raci}
            onChange={setRaci}
            departments={departments}
          />

          <div
            aria-live="polite"
            className={`rounded-[var(--radius-md)] border p-3 text-small ${
              tooMany
                ? 'border-[var(--status-danger-line)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
            }`}
          >
            <Trans
              i18nKey="assignments.bulk.matched"
              count={matched}
              values={{ count: matched }}
              components={{ b: <strong className="font-medium" /> }}
            />
            {tooMany && <> {t('assignments.bulk.capHint')}</>}
          </div>

          {bulk.error && <Notice tone="danger">{errorMessage(bulk.error)}</Notice>}
        </div>
      )}
    </SideSheet>
  )
}
