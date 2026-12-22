import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { bumpUnreadCount, useInvalidateNotifications, useUnreadCount } from '../../lib/queries'
import { useCanOpen } from '../../lib/routeAccess'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowRight, Bell, CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { type Notification, notificationsApi } from '../../lib/api/notifications'
import { spring, overlayVariants, sheetVariants } from '../../ui/motion'
import { Button, Illustration, Skeleton } from '../../ui'
import KindIcon from '../../components/notifications/KindIcon'
import { notificationKindLabel, relativeTime as shortTime } from '../../lib/notificationText'

const SHEET = sheetVariants('right')

/**
 * Messages from the bell. The unread count is the shared query
 * (lib/queries/notifications — /inbox updates it too). Clicking the bell
 * opens Messages as a side sheet over the page: the latest 20 with their
 * read state, mark-read per row or all at once, and a link to the full
 * /inbox page. Esc, the scrim or picking a message closes it.
 */
export default function NotificationsBell() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const unread = useUnreadCount().data ?? 0
  const refreshNotifications = useInvalidateNotifications()
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Notification[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [focusIdx, setFocusIdx] = useState(-1)
  const navigate = useNavigate()
  const canOpen = useCanOpen()
  const panelRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([])

  const openPanel = async () => {
    setOpen(true)
    setLoading(true)
    setLoadError(false)
    setFocusIdx(-1)
    try {
      // Uses the paginated /api/notifications endpoint so we can show the
      // latest 20 and link to the full inbox at /inbox.
      const res = await notificationsApi.inboxNotifications({ limit: 20, offset: 0 })
      setNotes(res.notifications)
    } catch {
      // Say it failed — an empty list here would read as "nothing new".
      setLoadError(true)
    }
    setLoading(false)
  }

  const markAll = async () => {
    try {
      await notificationsApi.markAllNotificationsRead()
      bumpUnreadCount(qc, 'clear')
      void refreshNotifications()
      setNotes((n) => n.map((x) => ({ ...x, read_at: new Date().toISOString() })))
    } catch {
      /* silent */
    }
  }

  const markOne = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    try {
      await notificationsApi.markNotificationRead(id)
      bumpUnreadCount(qc, -1)
      void refreshNotifications()
      setNotes((n) => n.map((x) => (x.id === id ? { ...x, read_at: new Date().toISOString() } : x)))
    } catch {
      /* silent */
    }
  }

  const pick = async (n: Notification) => {
    try {
      if (!n.read_at) {
        await notificationsApi.markNotificationRead(n.id)
        bumpUnreadCount(qc, -1)
        void refreshNotifications()
      }
    } catch {
      /* silent */
    }
    setOpen(false)
    if (n.route && canOpen(n.route)) navigate(n.route)
  }

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false)
    }
    const timer = setTimeout(() => document.addEventListener('click', onClick), 0)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', onClick)
    }
  }, [open])

  // Close on Escape + Up/Down arrow row navigation + Enter to open. WCAG 2.1.2.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        return
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusIdx((i) => {
          const ni = Math.min(notes.length - 1, i + 1)
          rowRefs.current[ni]?.focus()
          return ni
        })
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusIdx((i) => {
          const ni = Math.max(0, i - 1)
          rowRefs.current[ni]?.focus()
          return ni
        })
      } else if (e.key === 'Enter' && focusIdx >= 0 && notes[focusIdx]) {
        e.preventDefault()
        void pick(notes[focusIdx])
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // Safe: `pick` is a stable function closed over via the current focusIdx/notes
    // snapshot. Adding it would re-register the listener on every render without
    // any behavioural change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, notes, focusIdx])

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => (open ? setOpen(false) : openPanel())}
        aria-label={t('components.notifications.ariaUnread', { count: unread })}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="pressable relative flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] transition-colors duration-[120ms] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] aria-expanded:bg-[var(--bg-hover)] aria-expanded:text-[var(--text-primary)] sm:h-8 sm:w-8"
        title={t('components.notifications.title')}
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unread > 0 && (
          <motion.span
            key={unread}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={spring.snappy}
            className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--btn-brand-bg)] px-1 text-[10px] font-semibold leading-none text-[var(--btn-brand-fg)] tabular-nums ring-2 ring-[var(--bg-panel)] sm:-right-1 sm:-top-1"
          >
            {unread > 99 ? '99+' : unread}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="scrim"
            aria-hidden
            variants={overlayVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[69]"
            style={{ background: 'var(--bg-overlay)' }}
          />
        )}
        {open && (
          <motion.div
            key="panel"
            role="dialog"
            aria-modal="false"
            aria-labelledby="notifications-heading"
            data-messages-sheet
            variants={SHEET}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-x-0 bottom-0 top-12 z-[70] flex flex-col overflow-hidden rounded-t-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-overlay)] sm:inset-x-auto sm:bottom-2 sm:right-2 sm:top-2 sm:w-[420px] sm:rounded-[var(--radius-panel)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <div>
                <h2 id="notifications-heading" className="type-h3 text-[var(--text-primary)]">
                  {t('shell.nav.tabs.messages')}
                </h2>
                <p className="text-caption text-[var(--text-tertiary)]">
                  {t('components.notifications.unread', { count: unread })}
                </p>
              </div>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAll}
                  className="-mr-1.5 inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-caption font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> {t('components.notifications.markAllRead')}
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {loading ? (
                <div className="divide-y divide-[var(--border-subtle)]" role="status" aria-busy="true">
                  <span className="sr-only">{t('common.loading')}</span>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="flex items-start gap-3 px-4 py-3">
                      <Skeleton className="w-7 h-7 flex-shrink-0" rounded="full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-3.5 w-4/5" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="py-8 px-6 text-center" role="alert">
                  <Illustration name="error" size={88} className="mx-auto mb-2" />
                  <div className="type-small font-semibold text-[var(--text-primary)]">{t('ui.empty.error.title')}</div>
                  <Button variant="secondary" size="sm" onClick={openPanel} className="mt-3">
                    {t('ui.state.retry')}
                  </Button>
                </div>
              ) : notes.length === 0 ? (
                <div className="py-8 px-6 text-center">
                  <Illustration name="inbox" size={88} className="mx-auto mb-2" />
                  <div className="type-small font-semibold text-[var(--text-primary)]">
                    {t('components.notifications.emptyTitle')}
                  </div>
                  <div className="text-caption text-[var(--text-tertiary)] mt-0.5">
                    {t('components.notifications.emptyBody')}
                  </div>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {notes.map((n, idx) => (
                    <li key={n.id} className="group relative">
                      <button
                        ref={(el) => (rowRefs.current[idx] = el)}
                        type="button"
                        onClick={() => pick(n)}
                        onFocus={() => setFocusIdx(idx)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-hover)] focus:outline-none"
                      >
                        <span className="relative mt-0.5">
                          <KindIcon kind={n.kind} size={28} />
                          {!n.read_at && (
                            <span
                              aria-hidden
                              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--color-signal)] ring-2 ring-[var(--bg-elevated)]"
                            />
                          )}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="flex items-baseline gap-2">
                            <span className="text-caption font-medium text-[var(--text-tertiary)] truncate first-letter:uppercase">
                              {notificationKindLabel(n.kind)}
                            </span>
                            <span className="ml-auto text-caption text-[var(--text-tertiary)] whitespace-nowrap tabular-nums">
                              {shortTime(n.created_at)}
                            </span>
                          </span>
                          <span
                            className={`block text-small ${!n.read_at ? 'font-semibold text-[var(--text-primary)]' : 'font-medium text-[var(--text-secondary)]'}`}
                          >
                            {n.subject}
                          </span>
                          {n.body && (
                            <span className="block text-caption text-[var(--text-tertiary)] mt-0.5 line-clamp-2">
                              {n.body}
                            </span>
                          )}
                        </span>
                      </button>
                      {!n.read_at && (
                        <button
                          type="button"
                          onClick={(e) => markOne(n.id, e)}
                          className="absolute bottom-2 right-3 h-7 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 text-caption font-medium text-[var(--text-secondary)] opacity-0 shadow-[var(--shadow-card)] transition-opacity hover:text-[var(--text-primary)] focus-visible:opacity-100 group-hover:opacity-100"
                        >
                          {t('components.notifications.markRead')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex-shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  navigate('/inbox')
                }}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 text-caption font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {t('components.notifications.viewAll')} <ArrowRight className="w-3 h-3" aria-hidden />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
