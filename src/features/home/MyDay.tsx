import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Inbox, RefreshCw } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { resolvePermissions } from '../../lib/rbac'
import { useCanOpen, firstOpen } from '../../lib/routeAccess'
import { useFmt } from '../../lib/fmt'
import { ButtonLink, IconButton, Skeleton, SkeletonCard, StateBoundary, Tooltip } from '../../ui'
import PageHeader from '../../ui/PageHeader'
import { stagger } from '../../ui/motion'
import { homePersona, type HomePersona, type HomeResponse } from '../../../shared/home'
import { useHome } from './queries'
import { EXECUTIVE, greetingKey, nextAction, personaSub, type NextAction } from './model'
import HomeBlocks from './HomeBlocks'
import NextActionCard from './lead/NextActionCard'
import DeadlineRunway from './lead/DeadlineRunway'
import ExecutiveLead from './lead/ExecutiveLead'

/**
 * `/` — the persona home. GET /api/dashboard/home decides which blocks the
 * session may see (shared/access permissions) and scopes them to the user;
 * the persona (from `primaryRole`, else permissions) only orders them.
 *
 * Anatomy: greeting + persona title → the one thing to do next beside the
 * deadline runway (executives: three big numbers and one action) → the
 * persona's blocks. Every link goes through `useCanOpen`, so nothing points at
 * a page the user cannot open.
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
          size="md"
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
          size="lg"
          onClick={() => void home.refetch()}
          disabled={home.isFetching}
          label={t('home.refresh')}
          icon={<RefreshCw className={home.isFetching ? 'animate-spin' : ''} aria-hidden />}
        />
      </Tooltip>
    </>
  )

  return (
    <div data-persona={persona}>
      <PageHeader
        variant="hero"
        eyebrow={greeting}
        title={t(`home.persona.${persona}.title`)}
        description={personaSub(t, persona, data)}
        actions={actions}
      />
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
    <div className="space-y-10">
      {data.persona !== 'operator' &&
        (executive ? (
          <ExecutiveLead data={data} action={next} fallback={execFallback} />
        ) : (
          <motion.div
            {...stagger.container()}
            className={`grid grid-cols-1 gap-4 ${hasRunway ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : ''}`}
          >
            <motion.div {...stagger.item} className="flex min-w-0 [&>*]:min-w-0 [&>*]:flex-1">
              <NextActionCard action={next} />
            </motion.div>
            {hasRunway && (
              <motion.div {...stagger.item} className="flex min-w-0 [&>*]:min-w-0 [&>*]:flex-1">
                <DeadlineRunway data={data} />
              </motion.div>
            )}
          </motion.div>
        ))}
      <HomeBlocks data={data} can={can} perms={perms} />
    </div>
  )
}

function HomeSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="space-y-10" aria-busy="true" aria-label={t('home.loading')}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="surface-paper space-y-4 p-7">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="mt-8 h-10 w-36" />
        </div>
        <div className="surface-paper space-y-4 p-7">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-2 w-full" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  )
}
