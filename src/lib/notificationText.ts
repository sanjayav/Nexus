import type { TFunction } from 'i18next'
import i18n from '../i18n'
import { localeFor } from './fmt'

/** Notification wording shared by the inbox page and the shell's bell. */

function ymd(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** Day bucket for grouping: Today / Yesterday / "Mon 12 Oct". */
export function dayBucket(iso: string, t: TFunction, lng?: string): { key: string; label: string } {
  const d = new Date(iso)
  const today = new Date()
  const yest = new Date()
  yest.setDate(today.getDate() - 1)
  const key = ymd(d)
  if (key === ymd(today)) return { key, label: t('inbox.today') }
  if (key === ymd(yest)) return { key, label: t('inbox.yesterday') }
  const sameYear = d.getFullYear() === today.getFullYear()
  return {
    key,
    label: new Intl.DateTimeFormat(localeFor(lng), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: sameYear ? undefined : 'numeric',
    }).format(d),
  }
}

/** Short relative time ("5m", "3h", "2d") with a date fallback after a week. */
export function relativeTime(iso: string, lng?: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return i18n.t('components.time.justNow')
  if (mins < 60) return i18n.t('components.time.minutesShort', { count: mins })
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return i18n.t('components.time.hoursShort', { count: hrs })
  const days = Math.floor(hrs / 24)
  if (days < 7) return i18n.t('components.time.daysShort', { count: days })
  return new Intl.DateTimeFormat(localeFor(lng ?? i18n.language), { month: 'short', day: 'numeric' }).format(
    new Date(iso),
  )
}

/** Localised label for a notification `kind` (falls back to the humanised slug). */
export function notificationKindLabel(kind: string): string {
  return i18n.t(`components.notifications.kinds.${kind}`, { defaultValue: kind.replace(/_/g, ' ') })
}
