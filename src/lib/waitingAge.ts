import type { TFunction } from 'i18next'

/**
 * How long something has waited (in a review queue, for an approver).
 * One scale everywhere: under 2 days is calm, 2–7 days a warning, over a
 * week overdue for attention.
 */
export type AgeTone = 'neutral' | 'warning' | 'danger'

export const AGE_WARNING_HOURS = 48
export const AGE_DANGER_HOURS = 168

export function ageTone(hours: number | null | undefined): AgeTone {
  if (hours == null || hours < AGE_WARNING_HOURS) return 'neutral'
  return hours > AGE_DANGER_HOURS ? 'danger' : 'warning'
}

/** "5 hours" under two days, "3 days" after. Empty for an unknown age. */
export function agePhrase(t: TFunction, hours: number | null | undefined): string {
  if (hours == null) return ''
  return hours < AGE_WARNING_HOURS
    ? t('components.age.hours', { count: Math.max(1, Math.round(hours)) })
    : t('components.age.days', { count: Math.floor(hours / 24) })
}

/** "Waiting 3 days" — empty for an unknown age. */
export function waitingPhrase(t: TFunction, hours: number | null | undefined): string {
  return hours == null ? '' : t('components.age.waiting', { age: agePhrase(t, hours) })
}
