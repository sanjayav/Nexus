import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CornerDownLeft, Paperclip } from 'lucide-react'
import { StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { HomeItem, HomeMine } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'
import { daysPhrase } from './dates'

const DAY = 86_400_000

/**
 * Contributor home: my assignments only. Returned items are pinned first with
 * the reviewer's note inline; then overdue, this week, later.
 */
export default function MineBlock({ mine, can, today }: { mine: HomeMine; can: (to: string) => boolean; today: string }) {
  const { t } = useTranslation()
  const returned = mine.items.filter(i => i.status === 'rejected')
  const rest = mine.items.filter(i => i.status !== 'rejected')
  const weekEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * DAY).toISOString().slice(0, 10)
  const overdue = rest.filter(i => i.overdue)
  const week = rest.filter(i => !i.overdue && i.dueDate && i.dueDate <= weekEnd)
  const later = rest.filter(i => !i.overdue && !(i.dueDate && i.dueDate <= weekEnd))
  const all = can('/my-tasks') ? { to: '/my-tasks', label: t('home.mine.viewAll') } : null

  return (
    <HomeCard
      id="home-mine"
      title={t('home.mine.title')}
      subtitle={t('home.mine.counts', { open: mine.counts.open, returned: mine.counts.returned, awaiting: mine.counts.awaitingReview })}
      link={all}
    >
      {mine.counts.open === 0 ? (
        <CardEmpty title={t('home.mine.emptyTitle')} body={t('home.mine.emptyBody')} />
      ) : (
        <div className="space-y-4">
          {returned.length > 0 && (
            <Group id="returned" title={t('home.mine.returned')} count={mine.counts.returned} tone="danger">
              {returned.map(i => <MineRow key={i.id} item={i} can={can} today={today} />)}
            </Group>
          )}
          {overdue.length > 0 && (
            <Group id="overdue" title={t('home.mine.overdue')} count={overdue.length} tone="danger">
              {overdue.map(i => <MineRow key={i.id} item={i} can={can} today={today} />)}
            </Group>
          )}
          {week.length > 0 && (
            <Group id="week" title={t('home.mine.dueThisWeek')} count={week.length}>
              {week.map(i => <MineRow key={i.id} item={i} can={can} today={today} />)}
            </Group>
          )}
          {later.length > 0 && (
            <Group id="later" title={t('home.mine.later')} count={later.length}>
              {later.map(i => <MineRow key={i.id} item={i} can={can} today={today} />)}
            </Group>
          )}
        </div>
      )}
    </HomeCard>
  )
}

function Group({ id, title, count, tone, children }: { id: string; title: string; count: number; tone?: 'danger'; children: React.ReactNode }) {
  return (
    <div role="group" aria-labelledby={`mine-${id}`} data-group={id}>
      <h3 id={`mine-${id}`} className={`type-caption font-semibold mb-1.5 ${tone === 'danger' ? 'text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}>
        {title} <span className="tabular-nums">({count})</span>
      </h3>
      <ul className="divide-y divide-[var(--border-subtle)]">{children}</ul>
    </div>
  )
}

function MineRow({ item, can, today }: { item: HomeItem; can: (to: string) => boolean; today: string }) {
  const { t } = useTranslation()
  const f = useFmt()
  const to = `/my-tasks?open=${encodeURIComponent(item.id)}`
  const open = can(to)
  const days = item.dueDate ? Math.round((Date.parse(`${item.dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null
  return (
    <li className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3" data-item={item.id}>
      <div className="flex-1 min-w-0">
        <p className="type-small font-medium text-[var(--text-primary)] break-words">
          <span className="tabular-nums text-[var(--text-tertiary)] mr-1.5">{item.code}</span>{item.label}
        </p>
        <p className="type-caption text-[var(--text-tertiary)] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {item.entityName && <span>{item.entityName}</span>}
          <span className={item.overdue ? 'text-[var(--status-danger)] font-medium' : undefined}>
            {item.dueDate ? `${t('home.mine.due', { date: f.date(item.dueDate, { style: 'short' }) })} · ${daysPhrase(t, days ?? 0)}` : t('home.mine.noDue')}
          </span>
          <span className="inline-flex items-center gap-1">
            <Paperclip className="w-3 h-3" aria-hidden />
            {item.evidenceCount > 0 ? t('home.mine.evidence', { count: item.evidenceCount }) : t('home.mine.noEvidence')}
          </span>
        </p>
        {item.status === 'rejected' && item.returnNote && (
          <p className="mt-1.5 type-small text-[var(--text-secondary)] rounded-[var(--radius-sm)] bg-[var(--status-danger-soft)] px-2.5 py-1.5 flex gap-1.5">
            <CornerDownLeft className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-[var(--status-danger)]" aria-hidden />
            <span className="break-words">{item.returnedBy ? t('home.mine.noteBy', { name: item.returnedBy, note: item.returnNote }) : item.returnNote}</span>
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <StatusPill status={item.overdue && item.status !== 'rejected' ? 'overdue' : item.status} size="sm" />
        {open && (
          <Link to={to} className="btn-secondary h-9 px-3 text-[13px] whitespace-nowrap">
            {item.status === 'rejected' ? t('home.mine.fix') : t('home.mine.fill')}
          </Link>
        )}
      </div>
    </li>
  )
}
