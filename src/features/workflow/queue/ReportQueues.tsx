import { useTranslation } from 'react-i18next'
import type { HomeChapter, HomeSignature } from '../../../../shared/home'
import { useFmt } from '../../../lib/fmt'
import { useHome } from '../../../lib/queries'
import { useCanOpen } from '../../../lib/routeAccess'
import { ButtonLink, PageHeader, Skeleton, StateBoundary, StatusPill } from '../../../ui'
import type { PillTone } from '../../../ui/StatusPill'

/**
 * The two segments of the review queue that are not assignment decisions:
 * report sections waiting on the caller (to rewrite or to review) and frozen
 * report versions waiting for the caller's signature.
 *
 * Both read the persona-home payload (GET /api/dashboard/home), which the
 * server already scopes to the session: `chapters` for anyone who can own or
 * review a section (shared/access SECTION_QUEUE_PERMISSIONS), `signatures`
 * for holders of reports.signoff. It is read
 * through the shared `useHome` (lib/queries), so the shell, My Day and this
 * page share one request.
 * Read-only: the decision itself happens in the report (links below).
 */
const CHAPTER_TONE: Record<HomeChapter['status'], PillTone> = {
  returned: 'danger',
  in_review: 'info',
  drafting: 'warning',
  not_started: 'neutral',
  final: 'success',
}

/** Needs the caller now: sent back to its owner, or waiting for its reviewer. */
const needsMe = (c: HomeChapter) => c.status === 'returned' || (c.role === 'reviewer' && c.status === 'in_review')

function chapterOrder(a: HomeChapter, b: HomeChapter): number {
  const rank = (c: HomeChapter) => (needsMe(c) ? 0 : c.status === 'final' ? 2 : 1)
  return rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')
}

export function SectionsQueue() {
  const { t } = useTranslation()
  const f = useFmt()
  const can = useCanOpen()
  const q = useHome()
  const chapters = [...(q.data?.chapters ?? [])].sort(chapterOrder)

  return (
    <div>
      <PageHeader
        title={t('shell.reviewQueue.sections.title')}
        description={t('shell.reviewQueue.sections.subtitle')}
      />
      <StateBoundary
        loading={q.isPending}
        error={q.error}
        hasData={q.data !== undefined}
        onRetry={() => void q.refetch()}
        empty={chapters.length === 0}
        emptyState={{ art: 'noData', title: t('home.chapters.emptyTitle'), body: t('home.chapters.emptyBody') }}
        errorState={{
          variant: 'error',
          title: t('shell.reviewQueue.errorTitle'),
          body: t('shell.reviewQueue.errorBody'),
        }}
        skeleton={<QueueRowsSkeleton />}
      >
        <ul
          className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]"
          data-queue="sections"
        >
          {chapters.map((c) => {
            const to = `/reports/${encodeURIComponent(c.reportId)}?section=${encodeURIComponent(c.id)}`
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-needs-me={needsMe(c)}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-small font-medium text-[var(--text-primary)]">
                    <span className="tabular-nums text-[var(--text-tertiary)]">{c.number}</span> {c.title}
                  </p>
                  <p className="mt-0.5 truncate text-caption text-[var(--text-tertiary)]">
                    {[
                      c.reportTitle,
                      t(c.role === 'reviewer' ? 'home.chapters.toReview' : 'home.chapters.mine'),
                      c.dueDate
                        ? t('home.mine.due', { date: f.date(c.dueDate, { style: 'short' }) })
                        : t('home.mine.noDue'),
                      c.stale ? t('home.chapters.stale') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {c.returnNote && (
                    <p className="mt-1 line-clamp-2 text-caption text-[var(--text-secondary)]">“{c.returnNote}”</p>
                  )}
                </div>
                <StatusPill tone={c.overdue && c.status !== 'final' ? 'danger' : CHAPTER_TONE[c.status]}>
                  {t(`home.chapters.status.${c.status}`)}
                </StatusPill>
                {can(to) && (
                  <ButtonLink to={to} size="sm" variant={needsMe(c) ? 'primary' : 'secondary'}>
                    {t(c.role === 'reviewer' ? 'home.chapters.review' : 'home.chapters.write')}
                  </ButtonLink>
                )}
              </li>
            )
          })}
        </ul>
      </StateBoundary>
    </div>
  )
}

const signatureOrder = (a: HomeSignature, b: HomeSignature) =>
  Number(a.signedByMe) - Number(b.signedByMe) || a.frozenAt.localeCompare(b.frozenAt)

export function SignaturesQueue() {
  const { t } = useTranslation()
  const f = useFmt()
  const can = useCanOpen()
  const q = useHome()
  const signatures = [...(q.data?.signatures ?? [])].sort(signatureOrder)

  return (
    <div>
      <PageHeader
        title={t('shell.reviewQueue.signatures.title')}
        description={t('shell.reviewQueue.signatures.subtitle')}
      />
      <StateBoundary
        loading={q.isPending}
        error={q.error}
        hasData={q.data !== undefined}
        onRetry={() => void q.refetch()}
        empty={signatures.length === 0}
        emptyState={{ art: 'noData', title: t('home.signatures.emptyTitle'), body: t('home.signatures.emptyBody') }}
        errorState={{
          variant: 'error',
          title: t('shell.reviewQueue.errorTitle'),
          body: t('shell.reviewQueue.errorBody'),
        }}
        skeleton={<QueueRowsSkeleton />}
      >
        <ul
          className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]"
          data-queue="signatures"
        >
          {signatures.map((s) => {
            const to = `/reports/${encodeURIComponent(s.reportId)}?panel=signoff`
            return (
              <li key={s.versionId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-small font-medium text-[var(--text-primary)]">
                    {t('home.signatures.version', { report: s.reportTitle, version: s.versionLabel })}
                  </p>
                  <p className="mt-0.5 truncate text-caption text-[var(--text-tertiary)]">
                    {[
                      t('home.signatures.frozen', { date: f.date(s.frozenAt, { style: 'short' }) }),
                      t('home.signatures.progress', { signed: s.signed, required: s.required }),
                    ].join(' · ')}
                  </p>
                  <p
                    className="mt-0.5 truncate font-mono text-caption text-[var(--text-tertiary)]"
                    title={s.contentHash}
                  >
                    {t('home.signatures.hash', { hash: s.contentHash })}
                  </p>
                </div>
                {s.signedByMe ? (
                  <StatusPill tone="success">{t('home.signatures.signedByMe')}</StatusPill>
                ) : (
                  can(to) && (
                    <ButtonLink to={to} size="sm" variant="primary">
                      {t('home.signatures.sign')}
                    </ButtonLink>
                  )
                )}
              </li>
            )
          })}
        </ul>
      </StateBoundary>
    </div>
  )
}

function QueueRowsSkeleton() {
  return (
    <div aria-busy="true" className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2 py-3">
          <Skeleton height={14} width="45%" />
          <Skeleton height={12} width="30%" />
        </div>
      ))}
    </div>
  )
}
