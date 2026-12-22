/**
 * Due dates are calendar days. In UTC+8 the old instant arithmetic
 * (ceil((Date('2026-06-15') - now) / day)) said "2 days" at 07:00 on 14 June.
 */
import { calendarDate, daysUntil, isAssignmentOverdue } from '../../lib/journey'

const SH = 'Asia/Shanghai'
/** 07:00 in Shanghai on 14 June 2026 = 23:00 UTC on 13 June. */
const EARLY_14_JUNE_SH = Date.parse('2026-06-13T23:00:00Z')
/** 23:30 in Shanghai on 14 June 2026. */
const LATE_14_JUNE_SH = Date.parse('2026-06-14T15:30:00Z')

describe('daysUntil (calendar days)', () => {
  it('reads the calendar date in the given zone', () => {
    expect(calendarDate(EARLY_14_JUNE_SH, SH)).toBe('2026-06-14')
    expect(calendarDate(EARLY_14_JUNE_SH, 'UTC')).toBe('2026-06-13')
  })

  it('counts whole days in UTC+8 at any hour of the day', () => {
    expect(daysUntil('2026-06-15', EARLY_14_JUNE_SH, SH)).toBe(1)
    expect(daysUntil('2026-06-15', LATE_14_JUNE_SH, SH)).toBe(1)
    expect(daysUntil('2026-06-14', EARLY_14_JUNE_SH, SH)).toBe(0)
    expect(daysUntil('2026-06-13', LATE_14_JUNE_SH, SH)).toBe(-1)
  })

  it('reduces a timestamp to its calendar date first', () => {
    expect(daysUntil('2026-06-15T01:00:00+08:00', EARLY_14_JUNE_SH, SH)).toBe(1)
  })

  it('is null when undated or unparseable', () => {
    expect(daysUntil(null, EARLY_14_JUNE_SH, SH)).toBeNull()
    expect(daysUntil('', EARLY_14_JUNE_SH, SH)).toBeNull()
  })

  it('treats an item due today as not overdue', () => {
    const today = calendarDate(Date.now())
    expect(isAssignmentOverdue({ due_date: today, status: 'in_progress' })).toBe(false)
  })
})
