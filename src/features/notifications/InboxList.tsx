import { useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import type { Notification } from '../../lib/api/notifications'
import { Button, Skeleton } from '../../ui'
import { listItemMotion } from '../../ui/motion'
import { dayBucket } from '../../lib/notificationText'
import InboxRow from './InboxRow'

/**
 * Day-grouped inbox rows (Today, Yesterday, then dates) in one paper list.
 * Rows that leave the current view (marked read under "Unread") collapse out.
 */
export default function InboxList({
  rows,
  onOpen,
  onMarkRead,
  remaining,
  loadingMore,
  onLoadMore,
}: {
  rows: Notification[]
  onOpen: (n: Notification) => void
  onMarkRead: (n: Notification) => void
  remaining: number
  loadingMore: boolean
  onLoadMore: () => void
}) {
  const { t, i18n } = useTranslation()

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: Notification[] }[] = []
    rows.forEach((n) => {
      const b = dayBucket(n.created_at, t, i18n.language)
      let g = out.find((x) => x.key === b.key)
      if (!g) {
        g = { key: b.key, label: b.label, items: [] }
        out.push(g)
      }
      g.items.push(n)
    })
    return out
  }, [rows, t, i18n.language])

  return (
    <div className="border-y border-[var(--border-default)]">
      {groups.map((g, gi) => (
        <section key={g.key} aria-labelledby={`inbox-day-${g.key}`}>
          <h2
            id={`inbox-day-${g.key}`}
            className={`flex items-center justify-between bg-[var(--bg-secondary)] px-4 py-2 text-caption font-medium text-[var(--text-tertiary)] ${gi > 0 ? 'border-t border-[var(--border-subtle)]' : ''}`}
          >
            <span>{g.label}</span>
            <span className="tabular-nums text-[var(--text-quaternary)]">{g.items.length}</span>
          </h2>
          <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
            <AnimatePresence initial={false}>
              {g.items.map((n) => (
                <motion.li key={n.id} layout="position" {...listItemMotion}>
                  <InboxRow n={n} onOpen={() => onOpen(n)} onMarkRead={() => onMarkRead(n)} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      ))}
      {remaining > 0 && (
        <div className="flex justify-center border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3">
          <Button variant="ghost" size="sm" onClick={onLoadMore} loading={loadingMore} disabled={loadingMore}>
            {t('inbox.loadMore', { count: remaining })}
          </Button>
        </div>
      )}
    </div>
  )
}

export function InboxSkeleton() {
  return (
    <div className="border-y border-[var(--border-default)]" aria-hidden>
      <div className="bg-[var(--bg-secondary)] px-4 py-2.5">
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-start gap-3 px-4 py-3">
            <span className="w-2" />
            <Skeleton className="h-7 w-7 flex-shrink-0" rounded="full" />
            <div className="flex-1 space-y-2 pt-0.5">
              <Skeleton className={`h-3.5 ${i % 2 ? 'w-1/2' : 'w-2/3'}`} />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-3 w-8" />
          </div>
        ))}
      </div>
    </div>
  )
}
