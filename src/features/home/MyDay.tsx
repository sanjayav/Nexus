import { useTranslation } from 'react-i18next'
import { periodDisplayLabel } from '../../lib/periodLabel'
import { Inbox, RefreshCw } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { resolvePermissions } from '../../lib/rbac'
import { useCanOpen, firstOpen } from '../../lib/routeAccess'
import { useFmt } from '../../lib/fmt'
import { useContext } from 'react'
import { FrameworkContext } from '../../lib/frameworks'
import { useHome } from '../../lib/queries'
import { ButtonLink, IconButton, Skeleton, StateBoundary, Tooltip } from '../../ui'
import { homePersona, type HomePersona, type HomeResponse } from '../../../shared/home'
import { EXECUTIVE, blockListedByLead, greetingKey, nextAction, personaSub, type NextAction } from './model'
import HomeBlocks from './HomeBlocks'
import AskComposer from './lead/AskComposer'
import NeedsYou from './lead/NeedsYou'
import DeadlineRunway from './lead/DeadlineRunway'
import ExecutiveLead from './lead/ExecutiveLead'
import FutureTeaser from './lead/FutureTeaser'

/**
 * `/` — the persona home. GET /api/dashboard/home decides which blocks the
 * session may see (shared/access permissions) and scopes them to the user;
 * the persona (from `primaryRole`, else permissions) only orders them. One
 * 880px column holds everything, the composer included.
 *
 * Anatomy: the greeting (with the persona's title and one line on where they
 * stand) → "Search or ask" (when the AI assistant is mounted) → "Needs you",
 * the rule-based next action and what queues behind it → the deadline strip
 * (executives: three plain figures) → the persona's blocks. Every link goes
 * through `useCanOpen`, so nothing points at a page the user cannot open.
 */
export default function MyDay() {
  const { user } = useAuth()
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const can = useCanOpen()
  const home = useHome(Boolean(user))
  const data = home.data
  const perms = resolvePermissions(user)
  const zh = i18n.language.startsWith('zh')
  const fullName = user?.name.trim() ?? ''
  const name = zh ? fullName : fullName.split(/\s+/)[0] || ''

  // Until the payload arrives, the session already tells us the persona.
  const persona: HomePersona =
    data?.persona ??
    homePersona({ primaryRole: user?.primaryRole, permissions: perms, isPlatformOperator: user?.isPlatformOperator })
  const updated = home.dataUpdatedAt
    ? new Date(home.dataUpdatedAt).toLocaleTimeString(zh ? 'zh-CN' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    : null
  const greeting = name ? t(`home.greeting.${greetingKey()}`, { name }) : t(`home.greeting.${greetingKey()}Anon`)

  const actions = (
    <>
      {data && data.unreadNotifications != null && can('/inbox') && (
        <ButtonLink
          to="/inbox"
          variant="secondary"
          icon={<Inbox className="h-4 w-4" aria-hidden />}
          className="whitespace-nowrap"
        >
          {data.unreadNotifications > 0
            ? t('home.inbox.unread', { count: data.unreadNotifications })
            : t('home.inbox.open')}
        </ButtonLink>
      )}
      <Tooltip content={updated ? t('home.updated', { time: updated }) : t('home.refresh')}>
        <IconButton
          onClick={() => void home.refetch()}
          disabled={home.isFetching}
          label={t('home.refresh')}
          icon={<RefreshCw className={home.isFetching ? 'animate-spin' : ''} aria-hidden />}
        />
      </Tooltip>
    </>
  )

  // The assistant answers for the framework the workspace is scoped to (the sidebar switcher), so the chip names that one.
  const framework = useContext(FrameworkContext)?.active

  return (
    <div data-persona={persona} className="mx-auto w-full max-w-[880px]">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="type-h1 text-[var(--text-primary)]" style={{ textWrap: 'balance' }}>
            {greeting}
          </h1>
          <p className="mt-1.5 text-body text-[var(--text-secondary)]">
            <span data-testid="home-persona-title" className="text-[var(--text-primary)]">
              {t(`home.persona.${persona}.title`)}
            </span>
            <span aria-hidden className="mx-1.5 text-[var(--text-quaternary)]">
              ·
            </span>
            {personaSub(t, persona, data)}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">{actions}</div>
      </header>
      {persona !== 'operator' && (
        <AskComposer
          className="mt-6"
          persona={persona}
          period={periodDisplayLabel(data?.period?.label, i18n.language)}
          framework={framework?.code ?? null}
        />
      )}
      {persona !== 'operator' && <FutureTeaser className="mt-4" />}
      <div className="mt-section">
        <StateBoundary
          loading={home.isPending}
          error={home.error}
          hasData={data !== undefined}
          onRetry={() => void home.refetch()}
          errorState={{ variant: 'error', title: t('home.error.title'), body: t('home.error.body') }}
          skeleton={<HomeSkeleton />}
        >
          {() => data && <HomeBody data={data} can={can} perms={perms} next={nextAction(data, can, t, f)} />}
        </StateBoundary>
      </div>
    </div>
  )
}

function HomeBody({
  data,
  can,
  perms,
  next,
}: {
  data: HomeResponse
  can: (to: string) => boolean
  perms: string[]
  next: NextAction | null
}) {
  const { t } = useTranslation()
  const executive = EXECUTIVE.has(data.persona)
  const hasRunway = data.deadlines.length > 0
  const reports = firstOpen(can, '/reports')
  const execFallback: NextAction | null = executive
    ? {
        id: 'report',
        stage: 'publish',
        tone: 'neutral',
        eyebrow: t('home.next.eyebrow.nothing'),
        title: t('home.summary.nothingForYou'),
        body: data.summary?.report
          ? t('home.summary.report', {
              total: data.summary.report.sections.total,
              final: data.summary.report.sections.final,
            })
          : undefined,
        meta: [],
        cta: reports ? { to: reports, label: t('home.summary.open') } : null,
      }
    : null

  return (
    <div className="space-y-section">
      {data.persona !== 'operator' &&
        (executive ? (
          <ExecutiveLead data={data} action={next} fallback={execFallback} />
        ) : (
          <>
            <NeedsYou action={next} />
            {hasRunway && <DeadlineRunway data={data} />}
          </>
        ))}
      <HomeBlocks data={data} can={can} perms={perms} listed={executive ? null : blockListedByLead(next)} />
    </div>
  )
}

function HomeSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="space-y-section" aria-busy="true" aria-label={t('home.loading')}>
      <div>
        <Skeleton className="h-6 w-32" />
        <div className="mt-3 space-y-3 border-y border-[var(--border-default)] py-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6 border-y border-[var(--border-default)] py-4 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>
    </div>
  )
}
