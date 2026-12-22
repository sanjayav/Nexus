import { useTranslation } from 'react-i18next'
import { CalendarClock } from 'lucide-react'
import type { HomeDeadline, HomeResponse } from '../../../../shared/home'
import { useFmt } from '../../../lib/fmt'
import { NumberTicker, Progress, SplitBar, StatusPill } from '../../../ui'
import { completion, nextDeadline, pace } from '../model'
import { daysPhrase } from '../blocks/dates'

/**
 * Progress towards the reporting deadline: days left (the big number), then
 * time used vs figures approved on the same 0–100 scale — the pace check —
 * then where the year's figures stand and every deadline with its countdown
 * in words. Renders nothing when the payload has no deadline.
 */
export default function DeadlineRunway({ data, className = '' }: { data: HomeResponse; className?: string }) {
  const { t } = useTranslation()
  const f = useFmt()
  const d = nextDeadline(data.deadlines)
  if (!d) return null
  const c = completion(data)
  const p = pace(data, c, d)
  const label = (x: HomeDeadline) =>
    x.kind === 'internal' ? t('home.deadline.internal') : (x.title ?? t('home.deadline.exchange'))
  const late = d.daysLeft < 0

  return (
    <section
      className={`surface-paper flex flex-col p-6 sm:p-7 ${className}`}
      data-home-block="deadlines"
      aria-labelledby="home-runway-title"
    >
      <h2
        id="home-runway-title"
        className="flex items-center gap-2 text-caption font-medium text-[var(--text-tertiary)]"
      >
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        {t('home.runway.title')}
      </h2>
      <div className="mt-3 flex items-baseline gap-2">
        <NumberTicker
          value={Math.abs(d.daysLeft)}
          format="integer"
          className={`type-display type-figure ${late ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}
        />
        <span className="text-small font-medium text-[var(--text-secondary)]">
          {t(late ? 'home.runway.daysLate' : 'home.runway.daysLeft', { count: Math.abs(d.daysLeft) })}
        </span>
      </div>
      <p className="mt-1 text-small text-[var(--text-tertiary)] truncate" title={label(d)}>
        {t('home.runway.until', { title: label(d), date: f.date(d.date) })}
      </p>

      {p && c && (
        <div className="mt-6 space-y-3" data-pace={p.behind ? 'behind' : 'on'}>
          <Bar
            caption={t('home.runway.timeUsed')}
            value={p.timeUsed}
            tone="neutral"
            text={f.percent(Math.round(p.timeUsed))}
          />
          <Bar
            caption={c.mineOnly ? t('home.runway.mineApproved') : t('home.runway.approved')}
            value={p.approved}
            tone="brand"
            text={f.percent(Math.round(p.approved))}
          />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
            <StatusPill tone={p.behind ? 'warning' : 'success'} size="sm">
              {p.behind
                ? t('home.runway.behind', { count: Math.round(p.timeUsed - p.approved) })
                : t('home.runway.onPace')}
            </StatusPill>
            <span className="text-caption text-[var(--text-tertiary)]">{t('home.runway.paceHint')}</span>
          </div>
        </div>
      )}

      {c && (
        <div className="mt-6">
          <SplitBar
            aria-label={t('home.runway.splitAria', { approved: c.approved, inReview: c.inReview, open: c.open })}
            segments={[
              { id: 'approved', value: c.approved, color: 'var(--status-success)', label: t('home.status.approved') },
              { id: 'review', value: c.inReview, color: 'var(--status-info)', label: t('home.runway.inReview') },
              { id: 'open', value: c.open, color: 'var(--text-quaternary)', label: t('home.runway.open') },
            ]}
            legend
          />
          {c.overdue > 0 && (
            <p className="mt-2 text-caption font-medium text-[var(--status-danger)]">
              {t('home.runway.overdue', { count: c.overdue })}
            </p>
          )}
        </div>
      )}

      <ul className="mt-auto pt-6 space-y-2" aria-label={t('home.deadline.aria')}>
        {data.deadlines.map((x) => (
          <li key={x.kind} data-deadline={x.kind} className="flex items-baseline justify-between gap-3 text-small">
            <span className="min-w-0 truncate text-[var(--text-secondary)]" title={label(x)}>
              {label(x)}
            </span>
            <span className="flex-shrink-0 whitespace-nowrap tabular-nums">
              <span className="text-[var(--text-primary)]">{f.date(x.date)}</span>
              <span
                className={`ml-2 ${x.daysLeft < 0 ? 'font-medium text-[var(--status-danger)]' : x.daysLeft <= 30 ? 'font-medium text-[var(--status-warning)]' : 'text-[var(--text-tertiary)]'}`}
              >
                {daysPhrase(t, x.daysLeft)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Bar({
  caption,
  value,
  tone,
  text,
}: {
  caption: string
  value: number
  tone: 'neutral' | 'brand'
  text: string
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-caption">
        <span className="text-[var(--text-secondary)]">{caption}</span>
        <span className="tabular-nums font-medium text-[var(--text-primary)]">{text}</span>
      </div>
      <Progress value={value} tone={tone} size="md" label={caption} />
    </div>
  )
}
