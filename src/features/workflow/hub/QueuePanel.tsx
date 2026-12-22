import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { useFmt } from '../../../lib/fmt'
import { itemLabel } from '../../../lib/itemLabel'
import { Avatar, EmptyState, NumberTicker } from '../../../ui'

interface QueuePanelProps {
  kind: 'review' | 'approval'
  items: QuestionAssignment[]
  entityName: Map<string, string>
  /** Queue route when the user may open it; null shows who handles it instead. */
  to: string | null
}

const PREVIEW = 5

/**
 * One of the two queues that wait on people: how many items, the oldest
 * first with who submitted them, where they come from, how long they have
 * waited and — when the work names one — who they are waiting on.
 */
export default function QueuePanel({ kind, items, entityName, to }: QueuePanelProps) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const review = kind === 'review'

  return (
    <section aria-labelledby={`queue-${kind}`} className="surface-paper overflow-hidden flex flex-col min-w-0">
      <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-4">
        <div className="min-w-0">
          <h3 id={`queue-${kind}`} className="type-h3 text-[var(--text-primary)]">
            {review ? t('workflowPage.reviewQueue') : t('workflowPage.approvalQueue')}
          </h3>
          <p className="mt-0.5 text-small text-[var(--text-tertiary)]">
            {review ? t('workflowPage.reviewQueueBody') : t('workflowPage.approvalQueueBody')}
          </p>
        </div>
        <NumberTicker value={items.length} className="type-h1 type-figure text-[var(--text-primary)]" />
      </header>

      {items.length === 0 ? (
        <EmptyState
          variant="cleared"
          density="compact"
          art={false}
          title={t('workflowPage.queueEmpty')}
          body={t('workflowPage.queueEmptyBody')}
        />
      ) : (
        <ul className="flex-1 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
          {items.slice(0, PREVIEW).map((a) => {
            const since = (review ? a.submitted_at : a.reviewed_at) ?? a.last_updated
            const waitingOn = review ? a.reviewerName : a.approverName
            return (
              <li key={a.id} className="flex items-center gap-3 px-5 py-3 min-w-0">
                <Avatar name={a.assigneeName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-small font-medium text-[var(--text-primary)] truncate">
                    {itemLabel(a, i18n.language)}
                  </p>
                  <p className="text-caption text-[var(--text-tertiary)] truncate">
                    <span className="font-mono">{a.gri_code}</span>
                    {' · '}
                    {a.assigneeName}
                    {entityName.get(a.entityId) && (
                      <>
                        {' · '}
                        {entityName.get(a.entityId)}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex-shrink-0 text-right">
                  <p className="text-caption text-[var(--text-secondary)] whitespace-nowrap">
                    {since
                      ? t(review ? 'workflowPage.submittedAgo' : 'workflowPage.reviewedAgo', {
                          time: f.relative(since),
                        })
                      : '—'}
                  </p>
                  {waitingOn && (
                    <p className="text-caption text-[var(--text-tertiary)] whitespace-nowrap truncate max-w-[12rem]">
                      {t('workflowPage.waitingOn', { name: waitingOn })}
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <footer className="mt-auto border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 h-11 flex items-center justify-between gap-3 text-small">
        <span className="text-[var(--text-tertiary)] truncate">
          {items.length > PREVIEW
            ? t('workflowPage.moreWaiting', { count: items.length - PREVIEW })
            : review
              ? t('workflowPage.handledByReviewers')
              : t('workflowPage.handledByApprovers')}
        </span>
        {to && (
          <Link
            to={to}
            className="inline-flex items-center gap-1 font-medium text-[var(--color-brand)] hover:underline underline-offset-2 whitespace-nowrap"
          >
            {review ? t('workflowPage.openReview') : t('workflowPage.openApproval')}{' '}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </footer>
    </section>
  )
}
