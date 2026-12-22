import { useNavigate } from 'react-router-dom'
import { Trans, useTranslation } from 'react-i18next'
import { ArrowRight, Calendar, SkipForward } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { getFramework } from '../../../lib/frameworks'
import { itemLabel } from '../../../lib/itemLabel'
import { taskRoute } from '../../../lib/journey'
import { Button, StatusPill } from '../../../ui'
import ReturnedNote from '../../../components/shared/ReturnedNote'
import { deadlineLabel, isOverdue, daysUntilDue } from './shared'

interface FocusCardProps {
  focus: QuestionAssignment | null
  totalApproved: number
  onSkip: () => void
  onSeeApproved: () => void
  /** 'fix' when the task was sent back. Default 'answer'. */
  kind?: 'answer' | 'fix'
  /** Opens the task. Default: open it inline in My Tasks. */
  onOpen?: (a: QuestionAssignment) => void
  entityName?: string
  /** One sentence of context under the title. */
  reason?: string
}

/**
 * The body of the "next action" lead: ONE task (picked by
 * `lib/journey.nextAction`) with its code, entity and deadline in words, the
 * reviewer's note when it was sent back, and one primary action. The empty
 * branch is the *cleared* state only — callers must not render it while
 * loading, on error, or when nothing is assigned.
 */
export default function FocusCard({
  focus,
  totalApproved,
  onSkip,
  onSeeApproved,
  kind = 'answer',
  onOpen,
  entityName,
  reason,
}: FocusCardProps) {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()

  if (!focus) {
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3" data-testid="focus-card-empty">
        <div className="min-w-0 flex-1">
          <h2 className="type-h2 text-[var(--text-primary)]">{t('tasks.focus.caughtUp')}</h2>
          <p className="type-small text-[var(--text-secondary)] mt-1 max-w-xl">
            {t('tasks.focus.noOpen')}{' '}
            {totalApproved > 0 && (
              <Trans
                i18nKey="tasks.focus.approvedThisPeriod"
                values={{ count: totalApproved }}
                components={{ b: <strong className="tabular-nums font-semibold text-[var(--text-primary)]" /> }}
              />
            )}
          </p>
        </div>
        {totalApproved > 0 && (
          <Button
            variant="secondary"
            onClick={onSeeApproved}
            icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
            iconPosition="right"
          >
            {t('tasks.focus.seeApproved')}
          </Button>
        )}
      </div>
    )
  }

  const fw = getFramework(focus.framework_id)
  const overdue = isOverdue(focus)
  const d = daysUntilDue(focus.due_date)
  const dueSoon = !overdue && d != null && d <= 7
  const open = () => (onOpen ? onOpen(focus) : navigate(taskRoute(focus)))
  const fix = kind === 'fix'

  return (
    <div className="min-w-0" data-testid="focus-card">
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className={`whitespace-nowrap text-caption ${fix ? 'text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
        >
          {fix ? t('tasks.next.kind.fix') : t('tasks.focus.upNext')}
        </span>
        {focus.due_date && (
          <StatusPill
            tone={overdue ? 'danger' : dueSoon ? 'warning' : 'neutral'}
            icon={<Calendar aria-hidden />}
            size="sm"
          >
            {deadlineLabel(focus.due_date, focus.status, t, i18n.language)}
          </StatusPill>
        )}
      </div>

      <h2 className="type-h2 mt-1.5 line-clamp-2 text-balance text-[var(--text-primary)]">
        {itemLabel(focus, i18n.language)}
      </h2>

      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-[var(--text-tertiary)]">
        {fw && <span className="font-medium text-[var(--text-secondary)] whitespace-nowrap">{fw.code}</span>}
        <span className="font-mono tabular-nums text-[var(--text-secondary)]">{focus.gri_code}</span>
        {entityName && (
          <>
            <span aria-hidden>·</span>
            <span className="truncate max-w-[18rem]">{entityName}</span>
          </>
        )}
      </div>

      {fix ? (
        <ReturnedNote note={focus.comment} className="mt-4 max-w-2xl" />
      ) : reason ? (
        <p className="mt-3 type-small text-[var(--text-secondary)] max-w-2xl">{reason}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={open} icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />} iconPosition="right">
          {fix ? t('tasks.next.fixNow') : t('tasks.next.answerNow')}
        </Button>
        <Button
          variant="ghost"
          onClick={onSkip}
          aria-label={t('tasks.focus.skipAria')}
          icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />}
        >
          {t('tasks.focus.skip')}
        </Button>
      </div>
    </div>
  )
}
