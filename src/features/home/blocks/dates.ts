import type { TFunction } from 'i18next'

/** "3 days left" / "Due today" / "5 days overdue" — words, not just colour. */
export function daysPhrase(t: TFunction, days: number): string {
  if (days === 0) return t('home.deadline.today')
  if (days > 0) return t('home.deadline.daysLeft', { count: days })
  return t('home.deadline.overdue', { count: -days })
}
