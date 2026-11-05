import type { TFunction } from 'i18next'

/** "3 days left" / "Due today" / "5 days overdue" — words, not just colour. */
export function daysPhrase(t: TFunction, days: number): string {
  if (days === 0) return t('home.deadline.today')
  if (days > 0) return t('home.deadline.daysLeft', { count: days })
  return t('home.deadline.overdue', { count: -days })
}

/** Waiting time for queue rows: hours under two days, days after. */
export function agePhrase(t: TFunction, hours: number | null): string {
  if (hours == null) return ''
  if (hours < 48) return t('home.queue.hours', { count: Math.max(1, hours) })
  return t('home.queue.days', { count: Math.floor(hours / 24) })
}
