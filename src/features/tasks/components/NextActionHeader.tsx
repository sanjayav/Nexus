import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NextAction } from '../../../lib/journey'
import { Button, Illustration, Meter, StateBoundary, Skeleton, SkeletonText } from '../../../ui'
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
      className="surface-paper overflow-hidden grid lg:grid-cols-[minmax(0,1fr)_17rem]"
    >
      <div className="p-6 sm:p-7 min-w-0">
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
              <Skeleton className="h-10 w-36" rounded="md" />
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
          className="border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-6 flex flex-col justify-center gap-5"
        >
          <Meter
            value={(action.approvedCount / total) * 100}
            caption={t('tasks.progress.caption')}
            valueText={t('tasks.progress.value', { approved: action.approvedCount, total })}
            tone={action.approvedCount === total ? 'success' : 'brand'}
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
      <dd className="type-h1 type-figure text-[var(--text-primary)] mt-0.5">{value}</dd>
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
    return <Message art="noData" title={t('tasks.next.unassigned.title')} body={t('tasks.next.unassigned.body')} />
  }

  if (action.kind === 'waiting') {
    return (
      <Message
        art="inbox"
        title={t('tasks.next.waiting.title', { count: action.waitingCount })}
        body={t('tasks.next.waiting.body')}
        cta={
          <Button variant="secondary" size="lg" onClick={onShowSubmitted}>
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
      <span className="text-small font-medium text-[var(--color-brand)]">{t('tasks.next.kicker')}</span>
      <h2 className="type-h1 text-[var(--text-primary)] mt-2 text-balance">{title}</h2>
      <p className="type-small text-[var(--text-secondary)] mt-2 max-w-2xl">{body}</p>
      <Button
        size="lg"
        className="mt-5"
        onClick={() => navigate(action.route)}
        icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
        iconPosition="right"
      >
        {t(`tasks.next.${kind}.cta`)}
      </Button>
    </div>
  )
}

function Message({ art, title, body, cta }: { art: 'noData' | 'inbox'; title: string; body: string; cta?: ReactNode }) {
  return (
    <div className="flex items-center gap-5 flex-wrap" role="status">
      <Illustration name={art} size={88} className="flex-shrink-0 -my-2" />
      <div className="min-w-0 flex-1">
        <h2 className="type-h2 text-[var(--text-primary)]">{title}</h2>
        <p className="type-small text-[var(--text-secondary)] mt-1 max-w-xl">{body}</p>
      </div>
      {cta}
    </div>
  )
}
