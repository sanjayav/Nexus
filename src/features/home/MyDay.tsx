import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Inbox, RefreshCw } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { EmptyState, Skeleton, SkeletonCard } from '../../ui'
import { resolvePermissions, hasPermission } from '../../lib/rbac'
import { homePersona, type HomePersona, type HomeResponse } from '../../../shared/home'
import useHome from './useHome'
import { useCanOpen } from './links'
import MineBlock from './blocks/MineBlock'
import QueueBlock from './blocks/QueueBlock'
import ProgressBlock from './blocks/ProgressBlock'
import OverdueBlock from './blocks/OverdueBlock'
import { AccessBlock, SetupBlock } from './blocks/AdminBlocks'
import { ChaptersBlock, SignaturesBlock } from './blocks/ReportBlocks'
import { AuditorBlock, DeadlineStrip, OperatorBlock, SummaryBlock } from './blocks/SummaryBlocks'

/**
 * `/` — the persona home. GET /api/dashboard/home decides which blocks the
 * session may see (shared/access permissions) and scopes them to the user;
 * the persona (from `primaryRole`, else permissions) only orders them.
 * Every link goes through `useCanOpen`, so a block never points at a page
 * the user cannot open.
 */
type BlockKey =
  | 'setup' | 'access' | 'signatures' | 'summary' | 'mine' | 'review' | 'approval'
  | 'progress' | 'overdue' | 'chapters' | 'auditor' | 'operator'

export const HOME_LAYOUT: Record<HomePersona, BlockKey[]> = {
  operator: ['operator'],
  admin: ['setup', 'access', 'approval', 'review', 'progress', 'overdue', 'summary', 'mine'],
  report_owner: ['progress', 'overdue', 'review', 'approval', 'chapters', 'summary', 'mine'],
  approver: ['approval', 'review', 'summary', 'progress', 'overdue', 'mine'],
  reviewer: ['review', 'approval', 'overdue', 'progress', 'mine'],
  contributor: ['mine', 'review', 'approval'],
  author: ['chapters', 'mine', 'summary'],
  board: ['signatures', 'summary', 'auditor'],
  auditor: ['auditor', 'summary'],
  viewer: ['summary', 'auditor'],
}

const WIDE: ReadonlySet<BlockKey> = new Set(['progress', 'mine', 'signatures', 'summary', 'operator', 'setup', 'chapters'])

function greetingKey(now = new Date()) {
  const h = now.getHours()
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'
}

export default function MyDay() {
  const { user } = useAuth()
  const { t, i18n } = useTranslation()
  const can = useCanOpen()
  const { data, error, loading, reload } = useHome(Boolean(user))
  const perms = resolvePermissions(user)
  const zh = (i18n.language ?? 'en').startsWith('zh')
  const fullName = user?.name?.trim() || ''
  const name = zh ? fullName : (fullName.split(/\s+/)[0] || '')

  // Until the payload arrives, the session already tells us the persona.
  const persona: HomePersona = data?.persona ?? homePersona({ primaryRole: user?.primaryRole, permissions: perms, isPlatformOperator: user?.isPlatformOperator })
  const updated = data
    ? new Date(data.generatedAt).toLocaleTimeString(zh ? 'zh-CN' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div className="max-w-6xl mx-auto py-1 space-y-5 sm:space-y-6" data-persona={persona}>
      <header className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="type-small text-[var(--text-tertiary)]">
              {name ? t(`home.greeting.${greetingKey()}`, { name }) : t(`home.greeting.${greetingKey()}Anon`)}
            </p>
            <h1 className="type-h1 text-[var(--text-primary)]" data-testid="home-title">{t(`home.persona.${persona}.title`)}</h1>
            <p className="type-body text-[var(--text-secondary)] mt-1">{personaSub(t, persona, data)}</p>
          </div>
          <div className="flex items-center gap-2">
            {data && data.unreadNotifications != null && can('/inbox') && (
              <Link to="/inbox" className="btn-secondary h-9 px-3 text-[13px]" data-home-link="inbox">
                <Inbox className="w-4 h-4" aria-hidden />
                {data.unreadNotifications > 0 ? t('home.inbox.unread', { count: data.unreadNotifications }) : t('home.inbox.open')}
              </Link>
            )}
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              className="btn-ghost h-9 w-9 inline-flex items-center justify-center rounded-md"
              aria-label={t('home.refresh')}
              title={updated ? t('home.updated', { time: updated }) : t('home.refresh')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            </button>
          </div>
        </div>
        {data && <DeadlineStrip deadlines={data.deadlines} />}
      </header>

      {error && !data ? (
        <EmptyState
          variant="error"
          title={t('home.error.title')}
          body={t('home.error.body')}
          onRetry={reload}
          detail={error instanceof Error ? error.message : null}
        />
      ) : !data ? (
        <div className="space-y-4" aria-busy="true" aria-label={t('home.loading')}>
          <Skeleton className="h-10 w-72 max-w-full" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
          </div>
        </div>
      ) : (
        <HomeBlocks data={data} can={can} perms={perms} onChanged={reload} />
      )}
    </div>
  )
}

function personaSub(t: TFunction, persona: HomePersona, data: HomeResponse | null): string {
  if (data?.mine && persona === 'contributor') {
    const c = data.mine.counts
    if (c.returned > 0) return t('home.persona.contributor.subReturned', { count: c.returned })
    return c.dueThisWeek > 0 ? t('home.persona.contributor.subWeek', { count: c.dueThisWeek }) : t('home.persona.contributor.sub')
  }
  if (persona === 'reviewer' && data?.review && data.review.count > 0) return t('home.persona.reviewer.subCount', { count: data.review.count })
  if (persona === 'approver' && data?.approval && data.approval.count > 0) return t('home.persona.approver.subCount', { count: data.approval.count })
  if (persona === 'board' && data?.signatures) {
    const n = data.signatures.filter(s => !s.signedByMe).length
    if (n > 0) return t('home.persona.board.subCount', { count: n })
  }
  return t(`home.persona.${persona}.sub`)
}

export function HomeBlocks({ data, can, perms, onChanged }: { data: HomeResponse; can: (to: string) => boolean; perms: string[]; onChanged: () => void }) {
  const { t } = useTranslation()
  const today = data.generatedAt.slice(0, 10)
  const canChase = ['workflow.review', 'workflow.approve', 'admin.assignments'].some(p => hasPermission(perms, p))
  const waitingSignature = (data.signatures ?? []).some(s => !s.signedByMe)

  const render = (k: BlockKey): ReactNode => {
    switch (k) {
      case 'operator': return data.operator ? <OperatorBlock operator={data.operator} can={can} /> : null
      case 'setup': return data.setup ? <SetupBlock setup={data.setup} can={can} /> : null
      case 'access': return data.access ? <AccessBlock access={data.access} can={can} /> : null
      case 'mine':
        if (!data.mine) return null
        // Secondary on other homes: shown only when the user has items of their own.
        if (data.persona !== 'contributor' && data.mine.counts.total === 0) return null
        return <MineBlock mine={data.mine} can={can} today={today} />
      case 'review':
        if (!data.review) return null
        if (data.persona === 'contributor' && data.review.count === 0) return null
        return <QueueBlock queue={data.review} can={can} />
      case 'approval':
        if (!data.approval) return null
        if (data.persona !== 'approver' && data.persona !== 'admin' && data.approval.count === 0) return null
        return <QueueBlock queue={data.approval} can={can} />
      case 'progress': return data.progress ? <ProgressBlock progress={data.progress} can={can} /> : null
      case 'overdue': return data.progress ? <OverdueBlock owners={data.progress.overdueByOwner} canChase={canChase} onChased={onChanged} /> : null
      case 'chapters':
        if (!data.chapters) return null
        if (data.persona !== 'author' && data.chapters.length === 0) return null
        return <ChaptersBlock chapters={data.chapters} can={can} />
      case 'signatures': return data.signatures ? <SignaturesBlock signatures={data.signatures} can={can} /> : null
      case 'summary':
        return data.summary
          ? <SummaryBlock summary={data.summary} deadlines={data.deadlines} nothingForYou={data.persona === 'board' && !waitingSignature} can={can} />
          : null
      case 'auditor': return data.auditor ? <AuditorBlock auditor={data.auditor} can={can} /> : null
    }
  }

  const blocks = HOME_LAYOUT[data.persona].map(k => ({ k, node: render(k) })).filter(b => b.node)
  if (blocks.length === 0) {
    return <EmptyState variant="cleared" title={t('home.empty.title')} body={t('home.empty.body')} />
  }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
      {blocks.map((b, i) => (
        <div key={b.k} className={i === 0 || WIDE.has(b.k) ? 'lg:col-span-2 min-w-0' : 'min-w-0'}>{b.node}</div>
      ))}
    </div>
  )
}
