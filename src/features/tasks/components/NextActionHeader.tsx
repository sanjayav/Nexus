import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NextAction } from '../../../lib/journey'
import { Button, Meter, StateBoundary, Skeleton, SkeletonText } from '../../../ui'
import FocusCard from './FocusCard'

export interface NextActionHeaderProps {
  loading: boolean
  error?: unknown
  onRetry?: () => void
  /** From `lib/journey.nextAction` — the one source of "what next". */
  action: NextAction | null
  entityName?: (a: QuestionAssignment) => string | undefined
  onOpenTask: (a: QuestionAssignment) => void
  onSkip: () => void
  onSeeApproved: () => void
  onShowSubmitted: () => void
}

/**
 * The lead of My Tasks: the ONE next action (returned work first, then the
 * most overdue, then the nearest deadline) and, beside it, where the user
 * stands overall. Truthful by construction: loading → skeleton, error →
 * error with retry, nothing assigned → "not assigned yet", and "all caught
 * up" only when the user has assignments and none is open.
 */
export default function NextActionHeader({
  loading,
  error,
  onRetry,
  action,
  entityName,
  onOpenTask,
  onSkip,
  onSeeApproved,
  onShowSubmitted,
}: NextActionHeaderProps) {
  const { t } = useTranslation()
  const total = action ? action.openCount + action.waitingCount + action.approvedCount : 0

  return (
    <section
      aria-label={t('tasks.next.aria')}
      className="grid gap-x-8 gap-y-5 border-y border-[var(--border-default)] py-5 lg:grid-cols-[minmax(0,1fr)_17rem]"
    >
      <div className="min-w-0">
        <StateBoundary
          loading={loading}
          error={error}
          onRetry={onRetry}
          compact
          errorState={{ title: t('tasks.next.errorTitle'), body: t('tasks.next.errorBody'), art: false }}
          skeleton={
            <div className="space-y-3" data-testid="next-action-loading">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-2/3" />
              <SkeletonText lines={1} className="max-w-sm" />
              <Skeleton className="h-8 w-32" rounded="md" />
            </div>
          }
        >
          {() =>
            action && (
              <ActionBody
                action={action}
                entityName={entityName}
                onOpenTask={onOpenTask}
                onSkip={onSkip}
                onSeeApproved={onSeeApproved}
                onShowSubmitted={onShowSubmitted}
              />
            )
          }
        </StateBoundary>
      </div>
      {action && !error && total > 0 && (
        <aside
          aria-label={t('tasks.progress.aria')}
          className="flex flex-col justify-center gap-4 border-t border-[var(--border-subtle)] pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"
        >
          <Meter
            value={(action.approvedCount / total) * 100}
            caption={t('tasks.progress.caption')}
            valueText={t('tasks.progress.value', { approved: action.approvedCount, total })}
            tone={action.approvedCount === total ? 'success' : 'ink'}
          />
          <dl className="grid grid-cols-2 gap-3">
            <Figure label={t('tasks.progress.open')} value={action.openCount} />
            <Figure label={t('tasks.progress.waiting')} value={action.waitingCount} />
          </dl>
        </aside>
      )}
    </section>
  )
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-[var(--text-tertiary)] truncate">{label}</dt>
      <dd className="type-figure mt-0.5 text-[var(--text-primary)]">{value}</dd>
    </div>
  )
}

function ActionBody({
  action,
  entityName,
  onOpenTask,
  onSkip,
  onSeeApproved,
  onShowSubmitted,
}: Omit<NextActionHeaderProps, 'loading' | 'error' | 'onRetry' | 'action'> & { action: NextAction }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const a = action.assignment

  if ((action.kind === 'answer' || action.kind === 'fix') && a) {
    const reason =
      action.overdueCount > 0
        ? t('tasks.next.reason.openOverdue', { count: action.openCount, overdue: action.overdueCount })
        : t('tasks.next.reason.open', { count: action.openCount })
    return (
      <FocusCard
        focus={a}
        kind={action.kind}
        totalApproved={action.approvedCount}
        entityName={entityName?.(a)}
        reason={reason}
        onOpen={onOpenTask}
        onSkip={onSkip}
        onSeeApproved={onSeeApproved}
      />
    )
  }

  if (action.kind === 'cleared') {
    return <FocusCard focus={null} totalApproved={action.approvedCount} onSkip={onSkip} onSeeApproved={onSeeApproved} />
  }

  if (action.kind === 'unassigned') {
    return <Message title={t('tasks.next.unassigned.title')} body={t('tasks.next.unassigned.body')} />
  }

  if (action.kind === 'waiting') {
    return (
      <Message
        title={t('tasks.next.waiting.title', { count: action.waitingCount })}
        body={t('tasks.next.waiting.body')}
        cta={
          <Button variant="secondary" onClick={onShowSubmitted}>
            {t('tasks.next.waiting.cta')}
          </Button>
        }
      />
    )
  }

  // Queue and stage actions (review / approve / onboard / assign / publish).
  const kind = action.kind
  const title =
    kind === 'review'
      ? t('tasks.next.review.title', { count: action.reviewCount })
      : kind === 'approve'
        ? t('tasks.next.approve.title', { count: action.approvalCount })
        : t(`tasks.next.${kind}.title`)
  const body =
    action.openCount > 0 ? t('tasks.next.thenOpen', { count: action.openCount }) : t(`tasks.next.${kind}.body`)

  return (
    <div className="min-w-0">
      <p className="text-caption text-[var(--text-tertiary)]">{t('tasks.next.kicker')}</p>
      <h2 className="type-h2 mt-1 text-balance text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1 max-w-2xl text-small text-[var(--text-secondary)]">{body}</p>
      <Button
        className="mt-4"
        onClick={() => navigate(action.route)}
        icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
        iconPosition="right"
      >
        {t(`tasks.next.${kind}.cta`)}
      </Button>
    </div>
  )
}

function Message({ title, body, cta }: { title: string; body: string; cta?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3" role="status">
      <div className="min-w-0 flex-1">
        <h2 className="type-h2 text-[var(--text-primary)]">{title}</h2>
        <p className="mt-1 max-w-xl text-small text-[var(--text-secondary)]">{body}</p>
      </div>
      {cta}
    </div>
  )
}
