import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, CornerUpLeft, RotateCcw, Send } from 'lucide-react'
import { Avatar, Button, ConfirmSheet, Input, Select, Textarea, notify } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import ReturnedNote from '../../../components/shared/ReturnedNote'
import type { GateFailure } from '../../../../shared/reports/lifecycle'
import type { Person, SectionDto } from '../api'
import { useSectionMutations } from '../queries'
import { errorMessage, readableError, gateMessage } from '../present'

/** What still stands between this section and the next step, one sentence per rule. */
function Blockers({ failures, testId }: { failures: GateFailure[]; testId?: string }) {
  const { t } = useTranslation()
  if (failures.length === 0) return null
  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--status-warning-line)] bg-[var(--status-warning-soft)] px-4 py-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-small font-medium text-[var(--text-primary)]">
        <AlertTriangle className="h-4 w-4 text-[var(--status-warning)]" aria-hidden />
        {t('reports.section.blockers')}
      </div>
      <ul
        className="list-disc space-y-1 pl-6 text-small text-[var(--text-secondary)]"
        aria-label={t('reports.section.blockers')}
        data-testid={testId}
      >
        {failures.map((f, i) => (
          <li key={i}>{gateMessage(f, t)}</li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Section footer: 提交审阅 for the author, 退回修改 / 定稿 for the reviewer
 * (four-eyes: never someone who edited it), 重新打开 for a finalised section.
 * Each refusing gate is listed by name; the server re-checks all of them.
 */
export function SectionActions({
  reportId,
  section,
  beforeAction,
}: {
  reportId: string
  section: SectionDto
  beforeAction: () => Promise<void>
}) {
  const { t } = useTranslation()
  const m = useSectionMutations(reportId)
  const [noteFor, setNoteFor] = useState<'return' | 'reopen' | null>(null)
  const [note, setNote] = useState('')

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await beforeAction()
      await fn()
      notify.success(done)
    } catch (e) {
      notify.error(t('reports.section.actionFailed'), { description: errorMessage(e, t) })
    }
  }

  const submitBlocked = section.gates.submit.ok ? [] : section.gates.submit.failures
  const finaliseBlocked = section.gates.finalise.ok ? [] : section.gates.finalise.failures
  const showReopen = section.can.reopen && section.status === 'final'
  if (!section.can.submit && !section.can.review && !showReopen && !section.returnNote) return null

  return (
    <div className="mt-10 space-y-4 border-t border-[var(--border-subtle)] pt-6">
      {section.returnNote && (section.status === 'returned' || section.status === 'drafting') && (
        <ReturnedNote note={section.returnNote} />
      )}
      {section.can.submit && <Blockers failures={submitBlocked} testId="submit-blockers" />}
      {section.can.review && <Blockers failures={finaliseBlocked} />}
      <div className="flex flex-wrap items-center gap-2">
        {section.can.submit && (
          <Button
            icon={<Send className="h-4 w-4" />}
            loading={m.submit.isPending}
            disabled={submitBlocked.length > 0}
            onClick={() => void run(() => m.submit.mutateAsync(section.id), t('reports.section.submitted'))}
          >
            {t('reports.section.submit')}
          </Button>
        )}
        {section.can.review && (
          <>
            <Button
              icon={<CheckCircle2 className="h-4 w-4" />}
              loading={m.finalise.isPending}
              disabled={finaliseBlocked.length > 0}
              onClick={() => void run(() => m.finalise.mutateAsync(section.id), t('reports.section.finalised'))}
            >
              {t('reports.section.finalise')}
            </Button>
            <Button
              variant="secondary"
              icon={<CornerUpLeft className="h-4 w-4" />}
              onClick={() => {
                setNote('')
                setNoteFor('return')
              }}
            >
              {t('reports.section.return')}
            </Button>
          </>
        )}
        {showReopen && (
          <Button
            variant="ghost"
            icon={<RotateCcw className="h-4 w-4" />}
            onClick={() => {
              setNote('')
              setNoteFor('reopen')
            }}
          >
            {t('reports.section.reopen')}
          </Button>
        )}
      </div>
      <ConfirmSheet
        open={noteFor !== null}
        onOpenChange={(o) => {
          if (!o) setNoteFor(null)
        }}
        title={
          noteFor === 'reopen'
            ? t('reports.section.reopenTitle', { number: section.number })
            : t('reports.section.returnTitle', { number: section.number })
        }
        description={noteFor === 'reopen' ? t('reports.section.reopenBody') : t('reports.section.returnBody')}
        confirmLabel={noteFor === 'reopen' ? t('reports.section.reopen') : t('reports.section.return')}
        tone={noteFor === 'reopen' ? 'default' : 'destructive'}
        onConfirm={async () => {
          if (note.trim().length < 2) throw new Error(t('reports.section.noteRequired'))
          try {
            await beforeAction()
            if (noteFor === 'reopen') await m.reopen.mutateAsync({ sectionId: section.id, reason: note })
            else await m.returnTo.mutateAsync({ sectionId: section.id, note })
          } catch (e) {
            throw readableError(e, t)
          }
          notify.success(noteFor === 'reopen' ? t('reports.section.reopened') : t('reports.section.returned'))
        }}
      >
        <Textarea
          label={t('reports.section.note')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          required
        />
      </ConfirmSheet>
    </div>
  )
}

/** 负责人 / 审阅人 / 截止日期 of a section (report owner); a read-only summary for everyone else. */
export function SectionAssign({
  reportId,
  section,
  people,
}: {
  reportId: string
  section: SectionDto
  people: Person[]
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const { assign } = useSectionMutations(reportId)
  const [owner, setOwner] = useState(section.ownerId ?? '')
  const [reviewer, setReviewer] = useState(section.reviewerId ?? '')
  const [due, setDue] = useState(section.dueDate ?? '')
  useEffect(() => {
    setOwner(section.ownerId ?? '')
    setReviewer(section.reviewerId ?? '')
    setDue(section.dueDate ?? '')
  }, [section.id, section.ownerId, section.reviewerId, section.dueDate])

  const save = async () => {
    try {
      await assign.mutateAsync({
        section_id: section.id,
        owner_id: owner || null,
        reviewer_id: reviewer || null,
        due_date: due || null,
      })
      notify.success(t('reports.assign.saved'))
    } catch (e) {
      notify.error(t('reports.assign.failed'), { description: errorMessage(e, t) })
    }
  }

  if (!section.can.assign) {
    const row = (label: string, name: string | null) => (
      <div className="flex items-center justify-between gap-3 py-2.5">
        <dt className="text-small text-[var(--text-tertiary)]">{label}</dt>
        <dd className="flex min-w-0 items-center gap-2 text-small text-[var(--text-primary)]">
          {name && <Avatar name={name} size="xs" />}
          <span className="truncate">{name ?? '—'}</span>
        </dd>
      </div>
    )
    return (
      <dl className="divide-y divide-[var(--border-subtle)]">
        {row(t('reports.assign.owner'), section.ownerName)}
        {row(t('reports.assign.reviewer'), section.reviewerName)}
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="text-small text-[var(--text-tertiary)]">{t('reports.assign.due')}</dt>
          <dd className="text-small tabular-nums text-[var(--text-primary)]">
            {section.dueDate ? f.date(section.dueDate) : '—'}
          </dd>
        </div>
      </dl>
    )
  }

  const unassigned = { value: '', label: t('reports.section.unassigned') }
  return (
    <div className="space-y-4">
      <p className="text-small text-[var(--text-secondary)]">{t('reports.assign.intro', { number: section.number })}</p>
      <Select
        label={t('reports.assign.owner')}
        name="section-owner"
        value={owner}
        onChange={(e) => setOwner(e.target.value)}
        options={[unassigned, ...people.filter((p) => p.canAuthor).map((p) => ({ value: p.id, label: p.name }))]}
      />
      <Select
        label={t('reports.assign.reviewer')}
        name="section-reviewer"
        value={reviewer}
        onChange={(e) => setReviewer(e.target.value)}
        hint={t('reports.assign.reviewerHint')}
        options={[
          unassigned,
          ...people.filter((p) => p.canReview && p.id !== owner).map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      <Input label={t('reports.assign.due')} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      <Button size="sm" variant="secondary" loading={assign.isPending} onClick={() => void save()}>
        {t('reports.assign.save')}
      </Button>
    </div>
  )
}
