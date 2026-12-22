import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { Button } from '../../../ui'
import { isOverdue, dateLocale, toIsoDay } from './shared'

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/** A dated event drawn on the grid next to the tasks (e.g. a filing deadline). */
export interface CalendarMarker {
  id: string
  date: string
  label: string
}

interface TaskCalendarProps {
  assignments: QuestionAssignment[]
  onPickDay: (isoDate: string) => void
  markers?: CalendarMarker[]
}

type Tone = 'overdue' | 'open' | 'submitted' | 'approved'
const TONE: Record<Tone, { bg: string; fg: string; dot: string }> = {
  overdue: { bg: 'var(--status-danger-soft)', fg: 'var(--status-danger)', dot: 'var(--status-danger)' },
  open: { bg: 'var(--status-neutral-soft)', fg: 'var(--text-secondary)', dot: 'var(--text-quaternary)' },
  submitted: { bg: 'var(--status-info-soft)', fg: 'var(--status-info)', dot: 'var(--status-info)' },
  approved: { bg: 'var(--status-success-soft)', fg: 'var(--status-success)', dot: 'var(--status-success)' },
}

function toneOf(a: QuestionAssignment): Tone {
  if (isOverdue(a)) return 'overdue'
  if (a.status === 'approved') return 'approved'
  if (a.status === 'submitted' || a.status === 'reviewed') return 'submitted'
  return 'open'
}

/**
 * Month grid of task due dates (and, when given, filing deadlines). Today is
 * marked with an ink disc; a day with tasks opens My Tasks filtered to it.
 * Weeks start on Monday (mainland and EU convention).
 */
export default function TaskCalendar({ assignments, onPickDay, markers = [] }: TaskCalendarProps) {
  const { t, i18n } = useTranslation()
  const locale = dateLocale(i18n.language)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayIso = toIsoDay(today)
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))

  const byDay = useMemo(() => {
    const map = new Map<string, QuestionAssignment[]>()
    for (const a of assignments) if (a.due_date) map.set(a.due_date, [...(map.get(a.due_date) ?? []), a])
    return map
  }, [assignments])
  const markersByDay = useMemo(() => {
    const map = new Map<string, CalendarMarker[]>()
    for (const m of markers) map.set(m.date, [...(map.get(m.date) ?? []), m])
    return map
  }, [markers])

  const days = useMemo(() => buildMonthGrid(cursor), [cursor])
  const shift = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1))
  const onThisMonth = cursor.getFullYear() === today.getFullYear() && cursor.getMonth() === today.getMonth()

  return (
    <div className="surface-paper overflow-hidden">
      <header className="flex items-center justify-between gap-3 px-4 sm:px-5 h-14 border-b border-[var(--border-subtle)]">
        <h3 className="type-h3 text-[var(--text-primary)] whitespace-nowrap" aria-live="polite">
          {cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
        </h3>
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            disabled={onThisMonth}
            onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}
          >
            {t('tasks.calendar.today')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-8 !px-0"
            onClick={() => shift(-1)}
            aria-label={t('tasks.calendar.prevMonth')}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-8 !px-0"
            onClick={() => shift(1)}
            aria-label={t('tasks.calendar.nextMonth')}
          >
            <ChevronRight className="w-4 h-4" aria-hidden />
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
        {WEEKDAY_KEYS.map((d) => (
          <div key={d} className="text-caption text-[var(--text-tertiary)] px-2 py-1.5">
            {t(`tasks.calendar.weekday.${d}`)}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-px bg-[var(--border-subtle)]">
        {days.map((date) => {
          const iso = toIsoDay(date)
          const inMonth = date.getMonth() === cursor.getMonth()
          const isToday = iso === todayIso
          const items = byDay.get(iso) ?? []
          const flags = markersByDay.get(iso) ?? []
          const shown = items.slice(0, flags.length > 0 ? 1 : 2)
          const more = items.length - shown.length
          const label = date.toLocaleDateString(locale, { dateStyle: 'full' })
          return (
            <button
              key={iso}
              type="button"
              disabled={items.length === 0}
              onClick={() => {
                if (items.length > 0) onPickDay(iso)
              }}
              aria-current={isToday ? 'date' : undefined}
              aria-label={[
                t('tasks.calendar.dayAria', { date: label, count: items.length }),
                ...flags.map((f) => t('tasks.calendar.filingAria', { title: f.label })),
              ].join('. ')}
              className={`group flex flex-col items-stretch text-left p-1.5 min-h-14 sm:min-h-24 min-w-0 transition-colors duration-micro disabled:cursor-default ${
                isToday
                  ? 'bg-[var(--color-brand-soft)]'
                  : inMonth
                    ? 'bg-[var(--bg-primary)]'
                    : 'bg-[var(--bg-secondary)]'
              } ${items.length > 0 ? 'hover:bg-[var(--bg-hover)] cursor-pointer' : ''}`}
            >
              <span
                className={`self-start inline-flex items-center justify-center min-w-6 h-6 px-1 rounded-full text-caption tabular-nums ${
                  isToday
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-semibold'
                    : inMonth
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-quaternary)]'
                }`}
              >
                {date.getDate()}
              </span>
              {/* Phones: one dot per item (codes don't fit a 50 px cell). */}
              <span className="mt-1 flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
                {flags.length > 0 && <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-primary)]" />}
                {items.slice(0, 4).map((it) => (
                  <span key={it.id} className="w-1.5 h-1.5 rounded-full" style={{ background: TONE[toneOf(it)].dot }} />
                ))}
              </span>
              <span className="mt-1 space-y-0.5 hidden sm:block min-w-0" aria-hidden>
                {flags.slice(0, 1).map((f) => (
                  <span
                    key={f.id}
                    className="flex items-center gap-1 min-w-0 px-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-primary)] text-caption text-[var(--text-primary)]"
                  >
                    <Flag className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate">{f.label}</span>
                  </span>
                ))}
                {shown.map((it) => (
                  <span
                    key={it.id}
                    className="block truncate text-caption font-mono px-1 rounded-[var(--radius-xs)]"
                    style={{ background: TONE[toneOf(it)].bg, color: TONE[toneOf(it)].fg }}
                  >
                    {it.gri_code}
                  </span>
                ))}
                {more > 0 && (
                  <span className="block text-caption text-[var(--text-tertiary)] px-1 whitespace-nowrap">
                    {t('tasks.calendar.more', { count: more })}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 sm:px-5 py-2.5 border-t border-[var(--border-subtle)] text-caption text-[var(--text-tertiary)]">
        {(['overdue', 'open', 'submitted', 'approved'] as const).map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full" style={{ background: TONE[k].dot }} aria-hidden />
            {t(`tasks.calendar.legend.${k}`)}
          </li>
        ))}
        {markers.length > 0 && (
          <li className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Flag className="w-3 h-3 text-[var(--text-primary)]" aria-hidden />
            {t('tasks.calendar.legend.filing')}
          </li>
        )}
      </ul>
    </div>
  )
}

function buildMonthGrid(cursor: Date): Date[] {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const start = new Date(first)
  const lead = (first.getDay() + 6) % 7
  start.setDate(first.getDate() - lead)
  // Only the weeks the month touches (4–6 rows), no trailing week of next month.
  const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
  const cells = Math.ceil((lead + days) / 7) * 7
  return Array.from({ length: cells }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
}
