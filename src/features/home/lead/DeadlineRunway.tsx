import { useTranslation } from 'react-i18next'
import type { HomeDeadline, HomeResponse } from '../../../../shared/home'
import { useFmt } from '../../../lib/fmt'
import { StatLedger, StatusPill, type StatLedgerItem } from '../../../ui'
import { completion, nextDeadline, pace } from '../model'
import { daysPhrase } from '../blocks/dates'

/**
 * Progress towards the reporting deadline as one hairline strip of figures:
 * days left, time used vs figures approved on the same 0–100 scale (the pace
 * check), then what is in review and still open — followed by every deadline
 * with its countdown in words. Renders nothing when the payload has no deadline.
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

  const items: StatLedgerItem[] = [
    {
      id: 'days',
      label: t(late ? 'home.exec.daysLate' : 'home.exec.daysLeft'),
      value: Math.abs(d.daysLeft),
      format: 'integer',
      tone: late ? 'danger' : undefined,
    },
  ]
  if (p && c) {
    items.push(
      { id: 'time', label: t('home.runway.timeUsed'), value: Math.round(p.timeUsed), format: 'integer', unit: '%' },
      {
        id: 'approved',
        label: c.mineOnly ? t('home.runway.mineApproved') : t('home.runway.approved'),
        value: Math.round(p.approved),
        format: 'integer',
        unit: '%',
        hint: (
          <StatusPill tone={p.behind ? 'warning' : 'success'} size="sm" title={t('home.runway.paceHint')}>
            {p.behind
              ? t('home.runway.behind', { count: Math.round(p.timeUsed - p.approved) })
              : t('home.runway.onPace')}
          </StatusPill>
        ),
      },
    )
  }
  if (c) {
    items.push(
      { id: 'review', label: t('home.runway.inReview'), value: c.inReview, format: 'integer' },
      {
        id: 'open',
        label: t('home.runway.open'),
        value: c.open,
        format: 'integer',
        tone: c.overdue > 0 ? 'danger' : undefined,
        hint: c.overdue > 0 ? t('home.runway.overdue', { count: c.overdue }) : undefined,
      },
    )
  }

  return (
    <section className={className} data-home-block="deadlines" aria-labelledby="home-runway-title">
      <h2 id="home-runway-title" className="type-h2 text-[var(--text-primary)]">
        {t('home.runway.title')}
      </h2>
      <div className="mt-3" data-pace={p ? (p.behind ? 'behind' : 'on') : undefined}>
        <StatLedger flush items={items} aria-label={t('home.runway.title')} />
      </div>
      <ul
        className="mt-3 flex flex-col gap-x-8 gap-y-1 text-small sm:flex-row sm:flex-wrap"
        aria-label={t('home.deadline.aria')}
      >
        {data.deadlines.map((x) => (
          <li key={x.kind} data-deadline={x.kind} className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 truncate text-[var(--text-secondary)]" title={label(x)}>
              {label(x)}
            </span>
            <span className="flex-shrink-0 whitespace-nowrap tabular-nums text-[var(--text-primary)]">
              {f.date(x.date)}
            </span>
            <span
              className={`flex-shrink-0 whitespace-nowrap tabular-nums ${x.daysLeft < 0 ? 'text-[var(--status-danger)]' : x.daysLeft <= 30 ? 'text-[var(--status-warning)]' : 'text-[var(--text-tertiary)]'}`}
            >
              {daysPhrase(t, x.daysLeft)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
