import { useTranslation } from 'react-i18next'
import { SplitBar } from '../../../ui'
import WaitingAge from '../../../components/shared/WaitingAge'
import type { HomeQueue } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'

/** Reviewer / approver queue: mine to decide, oldest first, with how long things have waited. */
export default function QueueBlock({ queue, can }: { queue: HomeQueue; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const route = queue.stage === 'review' ? '/workflow/review' : '/workflow/approval'
  const link = can(route) ? { to: route, label: t(`home.queue.${queue.stage}.open`) } : null
  const b = queue.ageBuckets

  return (
    <HomeCard
      id={`home-${queue.stage}`}
      title={t(`home.queue.${queue.stage}.title`)}
      subtitle={queue.count > 0 ? t('home.queue.sub', { count: queue.count }) : undefined}
      tone={queue.count > 0 ? (b.over7d > 0 ? 'danger' : 'brand') : undefined}
      link={link}
    >
      {queue.count === 0 ? (
        <CardEmpty
          title={t(`home.queue.${queue.stage}.empty`)}
          body={queue.excludedOwn > 0 ? t('home.queue.excludedOwn', { count: queue.excludedOwn }) : undefined}
        />
      ) : (
        <>
          <SplitBar
            className="mb-4"
            aria-label={t('home.queue.ageingAria')}
            segments={[
              { id: 'under2d', value: b.under2d, color: 'var(--text-quaternary)', label: t('home.queue.under2d') },
              { id: 'd2to7', value: b.d2to7, color: 'var(--status-warning)', label: t('home.queue.d2to7') },
              { id: 'over7d', value: b.over7d, color: 'var(--status-danger)', label: t('home.queue.over7d') },
            ]}
            legend
          />
          <ul className="divide-y divide-[var(--border-subtle)]">
            {queue.items.slice(0, 5).map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-2.5" data-item={i.id}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-small text-[var(--text-primary)]">
                    <span className="mr-1.5 font-mono text-[var(--text-tertiary)]">{i.code}</span>
                    {i.label}
                  </p>
                  <p className="truncate text-caption text-[var(--text-tertiary)]">
                    {[i.entityName, i.assigneeName].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <WaitingAge hours={i.ageHours} variant="pill" />
              </li>
            ))}
          </ul>
          {queue.excludedOwn > 0 && (
            <p className="mt-3 text-caption text-[var(--text-tertiary)]">
              {t('home.queue.excludedOwn', { count: queue.excludedOwn })}
            </p>
          )}
        </>
      )}
    </HomeCard>
  )
}
