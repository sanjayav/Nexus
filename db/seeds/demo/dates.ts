/**
 * Demo due dates, relative to the day the seed runs.
 *
 * The demo stories are written as calendar dates around a "story day"
 * (the day the story imagines as today). At seed time every authored date
 * moves by the distance between the story day and the real day, so the
 * story keeps its shape whenever it is seeded: items written as due after
 * the story day are upcoming, items written as due before it are overdue,
 * by the same number of days.
 */

const DAY_MS = 86_400_000

/** Story day of the global demo organisation (db/seeds/demo/org-structure.ts, client-assignments.ts). */
export const GLOBAL_STORY_DAY = '2026-05-28'
/** Story day of the mainland China demo organisation (db/seeds/demo/cn-lvyuan.ts). */
export const CN_STORY_DAY = '2026-10-26'

const utcDay = (iso: string): number => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Not a YYYY-MM-DD date: ${iso}`)
  return Date.parse(`${iso}T00:00:00Z`)
}

/** Today's date in UTC as YYYY-MM-DD. */
export function seedDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/** The authored date moved so that the story day falls on `today`. */
export function shiftDue(authored: string, storyDay: string, today: string = seedDay()): string {
  return new Date(utcDay(authored) + (utcDay(today) - utcDay(storyDay))).toISOString().slice(0, 10)
}

/** Midnight UTC `days` before a YYYY-MM-DD date, capped at `now` (a timestamp is never in the future). */
export function pastStamp(date: string, daysBefore = 0, now: Date = new Date()): string {
  return new Date(Math.min(utcDay(date) - daysBefore * DAY_MS, now.getTime())).toISOString()
}
