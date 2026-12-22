import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import type { Notification } from '../../lib/api/notifications'
import { Kbd, Tooltip } from '../../ui'
import KindIcon from '../../components/notifications/KindIcon'
import { notificationKindLabel, relativeTime } from '../../lib/notificationText'

/**
 * One inbox row. Unread rows carry a leaf dot and a strong subject; read rows
 * recede. Hover (or focus) swaps the timestamp for a "Mark read" action;
 * keyboard users press E on the focused row instead.
 */
export default function InboxRow({
  n,
  onOpen,
  onMarkRead,
}: {
  n: Notification
  onOpen: () => void
  onMarkRead: () => void
}) {
  const { t, i18n } = useTranslation()
  const unread = !n.read_at
  return (
    <div className="group relative" data-unread={unread || undefined}>
      <button
        type="button"
        data-inbox-row={n.id}
        onClick={onOpen}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-micro ease-out hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:shadow-[inset_2px_0_0_var(--color-signal)] focus-visible:outline-none"
      >
        <span aria-hidden className="mt-3 flex w-2 flex-shrink-0 justify-center">
          <span
            className={`h-1.5 w-1.5 rounded-full transition-opacity duration-fast ease-out ${unread ? 'bg-[var(--color-signal)] opacity-100' : 'opacity-0'}`}
          />
        </span>
        <span className="mt-0.5">
          <KindIcon kind={n.kind} size={28} />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-small ${unread ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
          >
            {unread && <span className="sr-only">{t('inbox.unreadSr')} </span>}
            {n.subject}
          </span>
          {n.body && (
            <span className="mt-0.5 line-clamp-1 block text-caption text-[var(--text-tertiary)]">{n.body}</span>
          )}
        </span>
        <span className="flex flex-shrink-0 flex-col items-end gap-0.5 pl-2 transition-opacity duration-micro ease-out sm:group-hover:opacity-0 sm:group-focus-within:opacity-0">
          <span className="whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)]">
            {relativeTime(n.created_at, i18n.language)}
          </span>
          <span className="hidden max-w-[16ch] truncate text-caption text-[var(--text-quaternary)] first-letter:uppercase sm:block">
            {notificationKindLabel(n.kind)}
          </span>
        </span>
      </button>
      {unread && (
        <Tooltip
          content={
            <span className="inline-flex items-center gap-1.5">
              {t('inbox.markRead')} <Kbd>E</Kbd>
            </span>
          }
        >
          <button
            type="button"
            onClick={onMarkRead}
            aria-label={t('inbox.markRead')}
            className="pressable absolute right-3 top-1/2 hidden h-8 -translate-y-1/2 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] px-2.5 text-caption font-medium text-[var(--text-primary)] opacity-0 shadow-[var(--btn-secondary-shadow)] transition-opacity duration-micro ease-out hover:bg-[var(--bg-hover)] focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 sm:inline-flex"
          >
            <Check className="h-3.5 w-3.5" aria-hidden />
            <span className="whitespace-nowrap">{t('inbox.markRead')}</span>
          </button>
        </Tooltip>
      )}
    </div>
  )
}
