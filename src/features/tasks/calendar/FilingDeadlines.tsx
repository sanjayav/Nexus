import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import type { CalendarRegion, RegulatoryCalendarItem } from '../../../lib/api/regulatoryCalendar'
import { getFramework } from '../../../lib/frameworks'
import { useFmt } from '../../../lib/fmt'
import { Badge, SegmentedControl, Section, Skeleton, StateBoundary, StatusPill, type PillTone } from '../../../ui'

const REGIONS: Array<CalendarRegion | 'all'> = ['all', 'CN', 'HK', 'EU', 'GLOBAL']

interface FilingDeadlinesProps {
  items: RegulatoryCalendarItem[] | undefined
  loading: boolean
  error: unknown
  onRetry: () => void
}

/** Highlighted (applies to you) first, then dated soonest first, then undated. */
function order(items: RegulatoryCalendarItem[]): RegulatoryCalendarItem[] {
  return [...items].sort((a, b) => {
    if (a.highlighted !== b.highlighted) return a.highlighted ? -1 : 1
    if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date)
    if (a.due_date) return -1
    if (b.due_date) return 1
    return 0
  })
}

/**
 * China and global filing deadlines as a dated list: a calendar leaf for the
 * date, the obligation, how far away it is in words, and what it covers.
 * Region is a segmented filter over the regions actually present.
 */
export default function FilingDeadlines({ items, loading, error, onRetry }: FilingDeadlinesProps) {
  const { t } = useTranslation()
  const [region, setRegion] = useState<CalendarRegion | 'all'>('all')
  const present = useMemo(() => new Set((items ?? []).map((i) => i.region)), [items])
  const shown = useMemo(() => {
    const all = order(items ?? [])
    return region === 'all' ? all : all.filter((i) => i.region === region)
  }, [items, region])
  const options = REGIONS.filter((r) => r === 'all' || present.has(r))

  return (
    <Section
      title={t('regCalendar.title')}
      description={t('regCalendar.subtitle')}
      actions={
        options.length > 2 && (
          <SegmentedControl<CalendarRegion | 'all'>
            size="sm"
            aria-label={t('regCalendar.regionFilter')}
            value={region}
            onChange={setRegion}
            options={options.map((r) => ({
              value: r,
              label: r === 'all' ? t('regCalendar.allRegions') : t(`regCalendar.region.${r}`),
            }))}
          />
        )
      }
    >
      <StateBoundary
        loading={loading}
        error={error}
        onRetry={onRetry}
        hasData={items !== undefined}
        empty={items !== undefined && shown.length === 0}
        emptyState={{ framed: true, title: t('regCalendar.empty.title'), body: t('regCalendar.empty.body') }}
        errorState={{ title: t('regCalendar.error.title'), body: t('regCalendar.error.body') }}
        skeleton={
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full" rounded="lg" />
            ))}
          </div>
        }
      >
        <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-default)]">
          {shown.map((it) => (
            <DeadlineRow key={it.id} item={it} />
          ))}
        </ul>
      </StateBoundary>
    </Section>
  )
}

function tone(it: RegulatoryCalendarItem): PillTone {
  if (it.status === 'overdue') return 'danger'
  if (it.status === 'due_soon') return 'warning'
  if (it.status === 'no_fixed_date') return 'neutral'
  return 'info'
}

function DeadlineRow({ item }: { item: RegulatoryCalendarItem }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const fw = item.framework_id ? getFramework(item.framework_id) : undefined
  const zh = i18n.language.startsWith('zh')
  const when =
    item.due_date == null || item.days_until == null
      ? (item.due_note ?? (item.region === 'CN' ? t('regCalendar.perMeeNotice') : t('regCalendar.perNotice')))
      : item.days_until === 0
        ? t('regCalendar.dueToday')
        : item.days_until < 0
          ? t('regCalendar.overdue', { count: -item.days_until })
          : t('regCalendar.dueIn', { count: item.days_until })
  const due = item.due_date ? new Date(`${item.due_date}T00:00:00`) : null

  return (
    <li className="flex gap-4 sm:gap-5 px-4 sm:px-5 py-4 min-w-0">
      {due ? (
        <div
          aria-hidden
          className="flex-shrink-0 w-14 rounded-[var(--radius-md)] border border-[var(--border-default)] overflow-hidden text-center self-start"
        >
          <div className="text-caption bg-[var(--bg-secondary)] text-[var(--text-tertiary)] py-0.5 whitespace-nowrap">
            {due.toLocaleDateString(zh ? 'zh-CN' : undefined, { month: 'short' })}
          </div>
          <div className="type-h2 type-figure text-[var(--text-primary)] py-1">{due.getDate()}</div>
        </div>
      ) : (
        <div
          aria-hidden
          className="flex-shrink-0 w-14 h-[3.75rem] rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] flex items-center justify-center self-start text-[var(--text-quaternary)]"
        >
          <CalendarClock className="w-5 h-5" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="type-body font-medium text-[var(--text-primary)] text-pretty">{item.title}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 min-w-0">
          <StatusPill
            tone={tone(item)}
            size="sm"
            dot={item.status === 'due_soon' || item.status === 'overdue'}
            className="max-w-full"
          >
            <span className="truncate">{when}</span>
          </StatusPill>
          {item.highlighted && <Badge variant="brand">{t('regCalendar.appliesToYou')}</Badge>}
          {fw && (
            <Link
              to={`/disclosure-editor/${fw.id}`}
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]"
            >
              <Badge variant="outline">{fw.code}</Badge>
            </Link>
          )}
          <span className="text-caption text-[var(--text-tertiary)] whitespace-nowrap">
            {t(`regCalendar.region.${item.region}`)} · {t(`regCalendar.kind.${item.kind}`)}
            {item.due_date && (
              <>
                {' '}
                · <span className="tabular-nums">{f.date(item.due_date, { style: 'medium' })}</span>
              </>
            )}
          </span>
        </div>
        {item.detail && (
          <p className="mt-2 type-small text-[var(--text-secondary)] max-w-3xl text-pretty line-clamp-3">
            {item.detail}
          </p>
        )}
        {item.due_date && item.due_note && (
          <p className="mt-1 text-caption text-[var(--text-tertiary)]">{item.due_note}</p>
        )}
      </div>
    </li>
  )
}
