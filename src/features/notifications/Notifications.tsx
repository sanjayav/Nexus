import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Notification } from '../../lib/api/notifications'
import { errorMessage } from '../../lib/http/client'
import { useCanOpen } from '../../lib/routeAccess'
import { Button, Kbd, PageHeader, Select, StateBoundary, Tabs, notify, type EmptyStateProps } from '../../ui'
import { notificationKindLabel } from '../../lib/notificationText'
import InboxList, { InboxSkeleton } from './InboxList'
import { inboxView, useInbox, useMarkAllRead, useMarkRead } from './queries'
import { useRowKeyboard } from '../../components/shared/useRowKeyboard'

/**
 * The inbox — notifications addressed to the caller (enforced server-side),
 * 20 at a time, grouped by day. All / Unread tabs (client), a type filter
 * (server), mark read and mark all read. Keyboard: J/K or arrows move,
 * Enter opens, E marks read. Loading, error, empty, "all caught up" and
 * "filtered" are distinct states.
 */
type View = 'all' | 'unread'

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export default function NotificationsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const canOpen = useCanOpen()
  const [view, setView] = useState<View>('all')
  const [kind, setKind] = useState('all')
  const [kinds, setKinds] = useState<string[]>([])
  const inbox = useInbox(kind)
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const { rows, total, unread } = useMemo(() => inboxView(inbox.data), [inbox.data])

  // Remember every kind seen so the filter keeps its options while filtered.
  useEffect(() => {
    if (rows.length === 0) return
    setKinds((prev) => {
      const next = Array.from(new Set([...prev, ...rows.map((n) => n.kind)])).sort()
      return next.length === prev.length ? prev : next
    })
  }, [rows])

  const visible = useMemo(() => (view === 'unread' ? rows.filter((n) => !n.read_at) : rows), [rows, view])

  const readOne = (n: Notification) => {
    if (n.read_at) return
    markRead.mutate(n, { onError: (e) => notify.error(t('inbox.markFailed'), { description: errorMessage(e) }) })
  }
  // J / K move between rows, Enter opens, E marks the focused row read.
  const keyboardRoot = useRowKeyboard({
    rowAttribute: 'inbox-row',
    actions: {
      e: (id) => {
        const n = rows.find((x) => x.id === id)
        if (n) readOne(n)
      },
    },
  })

  const open = (n: Notification) => {
    readOne(n)
    if (n.route && canOpen(n.route)) void navigate(n.route)
  }

  const readAll = () => {
    const count = unread
    markAll.mutate(undefined, {
      onSuccess: () => notify.success(t('inbox.markedAll', { count })),
      onError: (e) => notify.error(t('inbox.markFailed'), { description: errorMessage(e) }),
    })
  }

  const loadMore = async () => {
    const r = await inbox.fetchNextPage()
    if (r.isError) notify.error(t('inbox.loadMoreFailed'), { description: errorMessage(r.error) })
  }

  const loaded = inbox.data !== undefined
  const nothingAtAll = loaded && total === 0 && kind === 'all'
  const emptyState: EmptyStateProps = nothingAtAll
    ? {
        art: 'inbox',
        title: t('inbox.empty.title'),
        body: t('inbox.empty.body'),
        cta: { label: t('inbox.empty.cta'), to: '/my-tasks' },
      }
    : view === 'unread' && rows.length > 0
      ? {
          variant: 'cleared',
          title: t('inbox.cleared.title'),
          body: t('inbox.cleared.body'),
          secondaryCta: { label: t('inbox.cleared.showAll'), onClick: () => setView('all') },
        }
      : {
          variant: 'filtered',
          title: t('inbox.filtered.title'),
          body: t('inbox.filtered.body'),
          onClearFilters: () => {
            setKind('all')
            setView('all')
          },
        }

  return (
    <>
      <PageHeader
        title={t('inbox.title')}
        description={
          loaded
            ? unread > 0
              ? t('inbox.summary', { unread, total })
              : t('inbox.summaryAllRead', { total })
            : undefined
        }
        actions={
          <Button
            variant="secondary"
            onClick={readAll}
            disabled={unread === 0 || markAll.isPending}
            loading={markAll.isPending}
            icon={<CheckCheck className="h-4 w-4" aria-hidden />}
          >
            {t('inbox.markAllRead')}
          </Button>
        }
      >
        <Tabs
          variant="underline"
          aria-label={t('inbox.tabs.label')}
          activeTab={view}
          onChange={(id) => setView(id === 'unread' ? 'unread' : 'all')}
          tabs={[
            { id: 'all', label: t('inbox.tabs.all'), count: loaded ? total : undefined },
            { id: 'unread', label: t('inbox.tabs.unread'), count: loaded ? unread : undefined },
          ]}
        />
      </PageHeader>

      {!nothingAtAll && !(inbox.error && !loaded) && (
        <div
          className="-mt-4 mb-4 flex flex-wrap items-center justify-between gap-3"
          role="toolbar"
          aria-label={t('inbox.filterAria')}
        >
          <Select
            size="sm"
            aria-label={t('inbox.kind.label')}
            className="w-full sm:w-56"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            options={[
              { value: 'all', label: t('inbox.kind.all') },
              ...kinds.map((k) => ({ value: k, label: sentence(notificationKindLabel(k)) })),
            ]}
          />
          <p className="hidden items-center gap-1.5 text-caption text-[var(--text-tertiary)] md:flex">
            <Kbd>J</Kbd>
            <Kbd>K</Kbd>
            <span className="mr-2">{t('inbox.keys.move')}</span>
            <Kbd>Enter</Kbd>
            <span className="mr-2">{t('inbox.keys.open')}</span>
            <Kbd>E</Kbd>
            <span>{t('inbox.keys.read')}</span>
          </p>
        </div>
      )}

      <StateBoundary
        loading={inbox.isPending}
        hasData={loaded}
        error={loaded ? null : inbox.error}
        onRetry={() => void inbox.refetch()}
        errorState={{ title: t('inbox.error.title'), body: t('inbox.error.body') }}
        skeleton={<InboxSkeleton />}
        empty={loaded && visible.length === 0}
        emptyState={emptyState}
      >
        <div
          ref={keyboardRoot}
          className={`transition-opacity duration-fast ease-out ${inbox.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          <InboxList
            rows={visible}
            onOpen={open}
            onMarkRead={readOne}
            remaining={Math.max(0, total - rows.length)}
            loadingMore={inbox.isFetchingNextPage}
            onLoadMore={() => void loadMore()}
          />
        </div>
      </StateBoundary>
    </>
  )
}
