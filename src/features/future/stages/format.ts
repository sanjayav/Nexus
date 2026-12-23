import { localeFor } from '../../../lib/fmt'

const isZh = (language: string) => language.startsWith('zh')

/** A due date in a table cell: ISO under zh (2027-01-20), "20 Jan 2027" otherwise. */
export function dueDate(year: number, monthDay: string, language: string): string {
  const iso = `${year}-${monthDay}`
  if (isZh(language)) return iso
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`))
}

/** A sign-off time: "2027-03-09 10:12" under zh, "9 Mar 2027, 10:12" otherwise. */
export function signedAt(year: number, monthDayTime: string, language: string): string {
  const [monthDay = '01-01', time = '00:00'] = monthDayTime.split('T')
  return isZh(language) ? `${year}-${monthDay} ${time}` : `${dueDate(year, monthDay, language)}, ${time}`
}

/** The first and last day of a month, as table dates, for a bill's billing period. */
export function monthBounds(year: number, month: number, language: string): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const mm = String(month).padStart(2, '0')
  return { from: dueDate(year, `${mm}-01`, language), to: dueDate(year, `${mm}-${last}`, language) }
}
