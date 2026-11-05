import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, CornerUpLeft, RotateCcw, Send } from 'lucide-react'
import Button from '../../../ui/Button'
import { ConfirmSheet, StatusPill, notify } from '../../../ui'
import { reportsApi, type Person, type SectionDto } from '../api'
import { SECTION_TONE, errorMessage, gateMessage } from '../present'

/**
 * Section footer: 提交审阅 for the author, 退回修改 / 定稿 for the reviewer
 * (four-eyes: never someone who edited it), 重新打开 for a finalised section.
 * Each refusing gate is listed by name; the server re-checks all of them.
 */
export function SectionActions({ section, beforeAction, onDone }: {
  section: SectionDto
  beforeAction: () => Promise<void>
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState<string | null>(null)
  const [noteFor, setNoteFor] = useState<'return' | 'reopen' | null>(null)
  const [note, setNote] = useState('')

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key)
    try {
      await beforeAction()
      await fn()
      notify.success(done)
      onDone()
    } catch (e) {
      notify.error(t('reports.section.actionFailed'), { description: errorMessage(e, t) })
    } finally {
      setBusy(null)
    }
  }

  const submitBlocked = !section.gates.submit.ok ? section.gates.submit.failures : []
  const finaliseBlocked = !section.gates.finalise.ok ? section.gates.finalise.failures : []

  return (
    <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill tone={SECTION_TONE[section.status]}>{t(`reports.sectionStatus.${section.status}`)}</StatusPill>
        {section.stale && <StatusPill tone="warning">{t('reports.section.staleFlag')}</StatusPill>}
        <span className="text-caption text-[var(--text-tertiary)]">
          {t('reports.section.people', { owner: section.ownerName ?? t('reports.section.unassigned'), reviewer: section.reviewerName ?? t('reports.section.unassigned') })}
        </span>
      </div>
      {section.returnNote && (section.status === 'returned' || section.status === 'drafting') && (
        <p className="text-small p-2.5 rounded-[var(--radius-md)] bg-[var(--status-danger-soft)] text-[var(--text-primary)]">{t('reports.section.returnNote', { note: section.returnNote })}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {section.can.submit && (
          <Button variant="primary" icon={<Send className="w-4 h-4" />} loading={busy === 'submit'} disabled={submitBlocked.length > 0}
            onClick={() => void run('submit', () => reportsApi.submitSection(section.id), t('reports.section.submitted'))}>
            {t('reports.section.submit')}
          </Button>
        )}
        {section.can.review && (
          <>
            <Button variant="secondary" icon={<CornerUpLeft className="w-4 h-4" />} onClick={() => { setNote(''); setNoteFor('return') }}>{t('reports.section.return')}</Button>
            <Button variant="brand" icon={<CheckCircle2 className="w-4 h-4" />} loading={busy === 'finalise'} disabled={finaliseBlocked.length > 0}
              onClick={() => void run('finalise', () => reportsApi.finaliseSection(section.id), t('reports.section.finalised'))}>
              {t('reports.section.finalise')}
            </Button>
          </>
        )}
        {section.can.reopen && section.status === 'final' && (
          <Button variant="ghost" icon={<RotateCcw className="w-4 h-4" />} onClick={() => { setNote(''); setNoteFor('reopen') }}>{t('reports.section.reopen')}</Button>
        )}
      </div>
      {section.can.submit && submitBlocked.length > 0 && (
        <ul className="text-small text-[var(--status-warning)] space-y-1" aria-label={t('reports.section.blockers')} data-testid="submit-blockers">
          {submitBlocked.map((f, i) => <li key={i}>{gateMessage(f, t)}</li>)}
        </ul>
      )}
      {section.can.review && finaliseBlocked.length > 0 && (
        <ul className="text-small text-[var(--status-warning)] space-y-1" aria-label={t('reports.section.blockers')}>
          {finaliseBlocked.map((f, i) => <li key={i}>{gateMessage(f, t)}</li>)}
        </ul>
      )}
      <ConfirmSheet
        open={noteFor !== null}
        onOpenChange={o => { if (!o) setNoteFor(null) }}
        title={noteFor === 'reopen' ? t('reports.section.reopenTitle', { number: section.number }) : t('reports.section.returnTitle', { number: section.number })}
        description={noteFor === 'reopen' ? t('reports.section.reopenBody') : t('reports.section.returnBody')}
        confirmLabel={noteFor === 'reopen' ? t('reports.section.reopen') : t('reports.section.return')}
        tone={noteFor === 'reopen' ? 'default' : 'destructive'}
        onConfirm={async () => {
          if (note.trim().length < 2) throw new Error(t('reports.section.noteRequired'))
          const n = note
          try {
            await beforeAction()
            if (noteFor === 'reopen') await reportsApi.reopenSection(section.id, n)
            else await reportsApi.returnSection(section.id, n)
          } catch (e) {
            throw new Error(errorMessage(e, t))
          }
          notify.success(noteFor === 'reopen' ? t('reports.section.reopened') : t('reports.section.returned'))
          onDone()
        }}
      >
        <label className="block">
          <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.section.note')}</span>
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={3}
            className="w-full px-3 py-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small text-[var(--text-primary)] outline-none focus:border-[var(--border-focus)]" />
        </label>
      </ConfirmSheet>
    </div>
  )
}

/** 负责人 / 审阅人 / 截止日期 of a section (report owner). */
export function SectionAssign({ section, people, onDone }: { section: SectionDto; people: Person[]; onDone: () => void }) {
  const { t } = useTranslation()
  const [owner, setOwner] = useState(section.ownerId ?? '')
  const [reviewer, setReviewer] = useState(section.reviewerId ?? '')
  const [due, setDue] = useState(section.dueDate ?? '')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setOwner(section.ownerId ?? ''); setReviewer(section.reviewerId ?? ''); setDue(section.dueDate ?? '') }, [section.id, section.ownerId, section.reviewerId, section.dueDate])
  const field = 'w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small text-[var(--text-primary)]'
  const save = async () => {
    setBusy(true)
    try {
      await reportsApi.assignSection({ section_id: section.id, owner_id: owner || null, reviewer_id: reviewer || null, due_date: due || null })
      notify.success(t('reports.assign.saved'))
      onDone()
    } catch (e) {
      notify.error(t('reports.assign.failed'), { description: errorMessage(e, t) })
    } finally {
      setBusy(false)
    }
  }
  if (!section.can.assign) {
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-small">
        <dt className="text-[var(--text-tertiary)]">{t('reports.assign.owner')}</dt><dd>{section.ownerName ?? '—'}</dd>
        <dt className="text-[var(--text-tertiary)]">{t('reports.assign.reviewer')}</dt><dd>{section.reviewerName ?? '—'}</dd>
        <dt className="text-[var(--text-tertiary)]">{t('reports.assign.due')}</dt><dd>{section.dueDate ?? '—'}</dd>
      </dl>
    )
  }
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-caption font-semibold text-[var(--text-secondary)] mb-1 block">{t('reports.assign.owner')}</span>
        <select className={field} value={owner} onChange={e => setOwner(e.target.value)} name="section-owner">
          <option value="">{t('reports.section.unassigned')}</option>
          {people.filter(p => p.canAuthor).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-caption font-semibold text-[var(--text-secondary)] mb-1 block">{t('reports.assign.reviewer')}</span>
        <select className={field} value={reviewer} onChange={e => setReviewer(e.target.value)} name="section-reviewer">
          <option value="">{t('reports.section.unassigned')}</option>
          {people.filter(p => p.canReview && p.id !== owner).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-caption font-semibold text-[var(--text-secondary)] mb-1 block">{t('reports.assign.due')}</span>
        <input type="date" className={field} value={due} onChange={e => setDue(e.target.value)} />
      </label>
      <Button size="sm" variant="primary" loading={busy} onClick={() => void save()}>{t('reports.assign.save')}</Button>
    </div>
  )
}
