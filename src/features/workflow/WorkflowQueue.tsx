import { useId, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import { useFramework } from '../../lib/frameworks'
import { useCanOpen } from '../../lib/routeAccess'
import { agePhrase, AGE_WARNING_HOURS } from '../../lib/waitingAge'
import { FrameworkBadge } from '../../components/FrameworkBadge'
import { Banner, Button, ButtonLink, SegmentedControl, Skeleton, StateBoundary, type StatLedgerItem } from '../../ui'
import { crossfadeVariants } from '../../ui/motion'
import DecisionBar from './components/DecisionBar'
import QueueCleared from './components/QueueCleared'
import DetailPane from './queue/DetailPane'
import QueueList from './queue/QueueList'
import { SectionsQueue, SignaturesQueue } from './queue/ReportQueues'
import { enteredStageAt, hoursSince, KIND_META, type QueueKind } from './queue/kinds'
import { useQueueData } from './queue/queries'
import { useQueueSession } from './queue/useQueueSession'

export type { QueueKind } from './queue/kinds'

/** A segment of the one review queue: two assignment queues, report sections, signatures. */
export type QueueSegment = QueueKind | 'sections' | 'signatures'

/**
 * The review queue — one page, four segments, each with its own URL so
 * notifications and e-mails keep landing on the right list:
 *
 *   /workflow/review      submissions to review
 *   /workflow/approval    reviewed items to approve
 *   /workflow/sections    report sections to rewrite or review
 *   /workflow/signatures  frozen report versions to sign
 *
 * The Review hub's second row (app/hubs/HubTabs) switches between the
 * segments this session may open and carries their counts.
 */
export default function WorkflowQueue({ kind }: { kind: QueueSegment }) {
  if (kind === 'sections') return <SectionsQueue />
  if (kind === 'signatures') return <SignaturesQueue />
  return <AssignmentQueue kind={kind} />
}

/**
 * Review (/workflow/review) and approval (/workflow/approval) queues.
 *
 *   submitted → reviewed → approved        (pass, A)
 *   review queue:   submitted → rejected   (return to contributor, R, comment required)
 *   approval queue: reviewed → submitted   (return to reviewer, R, comment required)
 *                   reviewed → rejected    (reject to contributor, comment required)
 *
 * Only items the server lets the caller decide are listed (named RACI, entity
 * scope, four-eyes); the rest of the stage is counted as "held back". The page
 * never claims "empty" until the queue has loaded.
 */
function AssignmentQueue({ kind }: { kind: QueueKind }) {
  const { t } = useTranslation()
  const can = useCanOpen()
  const meta = KIND_META[kind]
  const { active: framework } = useFramework()
  const [params, setParams] = useSearchParams()
  const allFrameworks = params.get('scope') === 'all'
  const setScope = (all: boolean) => {
    const next = new URLSearchParams(params)
    if (all) next.set('scope', 'all')
    else next.delete('scope')
    setParams(next, { replace: true })
  }
  const q = useQueueData(kind, allFrameworks ? null : framework.id)
  const queue = useMemo(() => q.data?.queue ?? [], [q.data])
  const entityName = q.data?.entityName ?? ((id: string) => id)
  const session = useQueueSession(kind, queue, (a) => `${a.gri_code} · ${entityName(a.entityId)}`)
  const { selected } = session

  const ledger = useMemo<StatLedgerItem[]>(() => {
    if (!q.data) return []
    const { inFramework, flags } = q.data
    const count = (s: string) => inFramework.filter((a) => a.status === s).length
    const ages = queue.map((a) => hoursSince(enteredStageAt(a, kind)) ?? 0)
    const oldest = ages.length ? Math.max(...ages) : null
    const stale = ages.filter((h) => h >= AGE_WARNING_HOURS).length
    const flagged = queue.filter((a) => (flags.get(a.id) ?? []).length > 0).length
    const other: StatLedgerItem =
      kind === 'review'
        ? {
            id: 'reviewed',
            label: t('workflowQueue.stats.alreadyReviewed'),
            value: count('reviewed'),
            tone: 'info',
            to: can('/workflow/approval') ? '/workflow/approval' : undefined,
          }
        : {
            id: 'inReview',
            label: t('workflowQueue.stats.stillInReview'),
            value: count('submitted'),
            tone: 'info',
            to: can('/workflow/review') ? '/workflow/review' : undefined,
          }
    return [
      {
        id: 'waiting',
        label: t(kind === 'review' ? 'workflowQueue.stats.waitingReview' : 'workflowQueue.stats.waitingApproval'),
        value: queue.length,
        tone: queue.length ? 'brand' : 'neutral',
        hint: oldest != null ? t('workflowQueue.stats.oldest', { age: agePhrase(t, oldest) }) : undefined,
      },
      { id: 'stale', label: t('workflowQueue.stats.stale'), value: stale, tone: stale ? 'warning' : 'neutral' },
      {
        id: 'flagged',
        label: t('workflowQueue.stats.flagged'),
        value: flagged,
        tone: flagged ? 'warning' : 'neutral',
        hint: t('workflowQueue.stats.flaggedHint'),
      },
      other,
      { id: 'approved', label: t('workflowStatus.status.approved'), value: count('approved'), tone: 'success' },
    ]
  }, [q.data, queue, kind, t, can])

  const aboutId = useId()
  const switchLink = can(meta.switchTo) ? meta.switchTo : null
  const elsewhere = q.data?.elsewhere.reduce((n, x) => n + x.count, 0) ?? 0

  return (
    <div>
      {/* One compact row, so the list and the detail start high on a 13-inch screen. */}
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="type-h1 text-[var(--text-primary)]" aria-describedby={aboutId}>
          {t(meta.title)}
        </h1>
        <FrameworkBadge size="sm" />
        <p id={aboutId} className="sr-only">
          {t(meta.subtitle)}
        </p>
        <SegmentedControl
          className="sm:ml-auto"
          size="sm"
          value={allFrameworks ? 'all' : 'active'}
          onChange={(v) => setScope(v === 'all')}
          options={[
            { value: 'active', label: framework.code },
            { value: 'all', label: t('workflowQueue.scope.all') },
          ]}
          aria-label={t('workflowQueue.scope.aria')}
        />
      </header>

      <StateBoundary
        loading={q.isPending}
        error={q.error}
        hasData={q.data !== undefined}
        onRetry={() => void q.refetch()}
        errorState={{
          variant: 'error',
          title: t('workflowQueue.errors.loadTitle'),
          body: t('workflowQueue.errors.loadBody'),
        }}
        skeleton={<QueueSkeleton />}
      >
        <QueueStats items={ledger} label={t('workflowQueue.stats.aria')} />

        {elsewhere > 0 && (
          <Banner
            tone="info"
            className="mb-6"
            title={t('workflowQueue.elsewhere.title', { count: elsewhere, framework: framework.code })}
            action={
              <Button size="sm" variant="secondary" onClick={() => setScope(true)}>
                {t('workflowQueue.elsewhere.showAll')}
              </Button>
            }
          />
        )}

        {queue.length === 0 || !q.data ? (
          <QueueCleared
            celebrate={session.clearedCount > 0}
            title={session.clearedCount > 0 ? t('workflowQueue.cleared.title') : t(`workflowQueue.empty.title_${kind}`)}
            body={
              session.clearedCount > 0
                ? t(`workflowQueue.cleared.body_${kind}`, { count: session.clearedCount })
                : t(`workflowQueue.empty.${kind}`)
            }
            note={
              q.data && q.data.heldBack > 0
                ? t(`workflowQueue.fourEyes.heldBack_${kind}`, { count: q.data.heldBack })
                : undefined
            }
            actions={
              <>
                {switchLink && (
                  <ButtonLink to={switchLink} variant="primary">
                    {t(meta.switchLabel)} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </ButtonLink>
                )}
                {can('/aggregator') && <ButtonLink to="/aggregator">{t('workflowQueue.empty.viewRollup')}</ButtonLink>}
              </>
            }
          />
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8">
            <QueueList
              kind={kind}
              queue={queue}
              selectedId={session.selectedId}
              flags={q.data.flags}
              entityName={entityName}
              heldBack={q.data.heldBack}
              onSelect={session.select}
            />
            <section aria-live="polite" className="min-w-0 lg:border-l lg:border-[var(--border-default)] lg:pl-6">
              <AnimatePresence mode="wait" initial={false}>
                {selected && (
                  <motion.div
                    key={selected.id}
                    variants={crossfadeVariants}
                    initial="initial"
                    animate="enter"
                    exit="exit"
                  >
                    <DetailPane
                      a={selected}
                      kind={kind}
                      flags={q.data.flags.get(selected.id) ?? []}
                      entity={entityName(selected.entityId)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
              {selected && (
                <DecisionBar
                  ref={session.commentRef}
                  passLabel={t(meta.passLabel)}
                  returnLabel={t(meta.returnLabel)}
                  rejectLabel={meta.rejectLabel ? t(meta.rejectLabel) : undefined}
                  onReject={meta.rejectLabel ? () => void session.decide('reject') : undefined}
                  comment={session.comment}
                  onComment={session.setComment}
                  commentError={session.commentError}
                  commentPlaceholder={t(`workflowQueue.detail.commentPlaceholder_${kind}`)}
                  index={session.index}
                  total={queue.length}
                  onPrev={() => session.go(-1)}
                  onNext={() => session.go(1)}
                  phase={session.phase && session.phase.id === selected.id ? session.phase : null}
                  onPass={() => void session.decide('pass')}
                  onReturn={() => void session.decide('return')}
                />
              )}
            </section>
          </div>
        )}
      </StateBoundary>
    </div>
  )
}

/**
 * The queue's figures as one slim line between hairlines: label, figure and
 * an optional note per entry. Entries that lead to the other queue are links.
 */
function QueueStats({ items, label }: { items: StatLedgerItem[]; label: string }) {
  return (
    <dl
      aria-label={label}
      className="mb-5 flex flex-wrap items-baseline gap-x-6 gap-y-1 border-y border-[var(--border-default)] py-2 text-small"
    >
      {items.map((it) => {
        const attention = it.tone === 'warning' && Number(it.value) > 0
        const body = (
          <>
            <dt className="text-[var(--text-tertiary)]">{it.label}</dt>
            <dd className="flex items-baseline gap-1.5">
              <span
                className={`font-figure font-medium tabular-nums ${attention ? 'text-[var(--status-warning)]' : 'text-[var(--text-primary)]'}`}
              >
                {it.value}
              </span>
              {it.hint && it.id === 'waiting' && (
                <span className="text-caption text-[var(--text-tertiary)]">{it.hint}</span>
              )}
            </dd>
          </>
        )
        return it.to ? (
          <Link
            key={it.id}
            to={it.to}
            data-stat={it.id}
            className="group flex items-baseline gap-1.5 whitespace-nowrap rounded-control underline-offset-4 hover:underline"
          >
            {body}
          </Link>
        ) : (
          <div key={it.id} data-stat={it.id} className="flex items-baseline gap-1.5 whitespace-nowrap">
            {body}
          </div>
        )
      })}
    </dl>
  )
}

function QueueSkeleton() {
  return (
    <div aria-busy="true">
      <div className="mb-5 flex h-9 items-center gap-6 border-y border-[var(--border-default)]">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={12} width={96} />
        ))}
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="hidden space-y-4 border-t border-[var(--border-default)] pt-4 lg:block">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton height={12} width="40%" />
              <Skeleton height={14} width="90%" />
            </div>
          ))}
        </div>
        <div className="space-y-4">
          <Skeleton height={28} width="70%" />
          <Skeleton height={14} width="45%" />
          <Skeleton height={96} />
          <Skeleton height={96} />
        </div>
      </div>
    </div>
  )
}
