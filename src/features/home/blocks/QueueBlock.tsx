import { useTranslation } from 'react-i18next'
import { StatusPill } from '../../../ui'
import type { HomeQueue } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'
import { agePhrase } from './dates'

/** Reviewer / approver queue: mine to decide, oldest first, with ageing buckets. */
export default function QueueBlock({ queue, can }: { queue: HomeQueue; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const route = queue.stage === 'review' ? '/workflow/review' : '/workflow/approval'
  const link = can(route) ? { to: route, label: t(`home.queue.${queue.stage}.open`) } : null
  const b = queue.ageBuckets
  const buckets = [
    { id: 'under2d', n: b.under2d, tone: 'neutral' },
    { id: 'd2to7', n: b.d2to7, tone: 'warning' },
    { id: 'over7d', n: b.over7d, tone: 'danger' },
  ] as const

  return (
    <HomeCard
      id={`home-${queue.stage}`}
      title={t(`home.queue.${queue.stage}.title`)}
      subtitle={queue.count > 0 ? t('home.queue.sub', { count: queue.count }) : undefined}
      link={link}
    >
      {queue.count === 0 ? (
        <CardEmpty title={t(`home.queue.${queue.stage}.empty`)} body={queue.excludedOwn > 0 ? t('home.queue.excludedOwn', { count: queue.excludedOwn }) : undefined} />
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2 mb-3" aria-label={t('home.queue.ageingAria')}>
            {buckets.map(x => (
              <div key={x.id} className="rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2">
                <dt className="type-caption text-[var(--text-tertiary)]">{t(`home.queue.${x.id}`)}</dt>
                <dd className={`type-figure text-[22px] leading-tight tabular-nums ${x.n > 0 && x.tone === 'danger' ? 'text-[var(--status-danger)]' : x.n > 0 && x.tone === 'warning' ? 'text-[var(--status-warning)]' : 'text-[var(--text-primary)]'}`}>{x.n}</dd>
              </div>
            ))}
          </dl>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {queue.items.slice(0, 6).map(i => (
              <li key={i.id} className="py-2 flex items-center gap-3" data-item={i.id}>
                <div className="flex-1 min-w-0">
                  <p className="type-small font-medium text-[var(--text-primary)] truncate">
                    <span className="tabular-nums text-[var(--text-tertiary)] mr-1.5">{i.code}</span>{i.label}
                  </p>
                  <p className="type-caption text-[var(--text-tertiary)] truncate">
                    {[i.entityName, i.assigneeName].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <StatusPill tone={(i.ageHours ?? 0) > 168 ? 'danger' : (i.ageHours ?? 0) >= 48 ? 'warning' : 'neutral'} size="sm">
                  {t('home.queue.waiting', { age: agePhrase(t, i.ageHours) })}
                </StatusPill>
              </li>
            ))}
          </ul>
          {queue.excludedOwn > 0 && <p className="type-caption text-[var(--text-tertiary)] mt-2">{t('home.queue.excludedOwn', { count: queue.excludedOwn })}</p>}
        </>
      )}
    </HomeCard>
  )
}
