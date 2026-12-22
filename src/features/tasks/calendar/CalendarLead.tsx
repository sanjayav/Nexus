import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { RegulatoryCalendarItem } from '../../../lib/api/regulatoryCalendar'
import { useFmt } from '../../../lib/fmt'
import { itemLabel } from '../../../lib/itemLabel'
import { rankOpenAssignments, taskRoute } from '../../../lib/journey'
import { daysUntilDue } from '../components/shared'
import { Skeleton } from '../../../ui'
import { stagger } from '../../../ui/motion'

interface CalendarLeadProps {
  filings: RegulatoryCalendarItem[] | undefined
  tasks: QuestionAssignment[] | undefined
}

/**
 * The two dates that matter most, side by side: the next filing deadline that
 * applies to the organisation, and the user's next open task. Proximity is
 * said in words ("12 days left", "3 days overdue"), never colour alone.
 */
export default function CalendarLead({ filings, tasks }: CalendarLeadProps) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const dated = (filings ?? [])
    .filter((i) => i.due_date && i.days_until != null && i.days_until >= 0)
    .sort((a, b) => (a.days_until ?? 0) - (b.days_until ?? 0))
  const filing = dated.find((i) => i.highlighted) ?? dated.at(0)
  const task = rankOpenAssignments((tasks ?? []).filter((a) => a.due_date)).at(0)
  const taskDays = task ? daysUntilDue(task.due_date) : null

  return (
    <motion.section
      {...stagger.container()}
      aria-label={t('calendar.lead.aria')}
      className="grid divide-y divide-[var(--border-subtle)] border-y border-[var(--border-default)] sm:grid-cols-2 sm:divide-x sm:divide-y-0"
    >
      <motion.div {...stagger.item} className="p-6 min-w-0">
        <p className="text-small text-[var(--text-tertiary)]">{t('calendar.lead.filing')}</p>
        {filings === undefined ? (
          <LeadSkeleton />
        ) : filing ? (
          <>
            <p className="mt-1.5 type-h1 type-figure text-[var(--text-primary)]">{proximity(t, filing.days_until)}</p>
            <p className="mt-2 type-small font-medium text-[var(--text-primary)] line-clamp-2 text-pretty">
              {filing.title}
            </p>
            <p className="mt-1 text-caption text-[var(--text-tertiary)] tabular-nums">
              {f.date(filing.due_date, { style: 'long' })}
            </p>
          </>
        ) : (
          <p className="mt-1.5 type-small text-[var(--text-secondary)]">{t('calendar.lead.noFiling')}</p>
        )}
      </motion.div>
      <motion.div {...stagger.item} className="p-6 min-w-0">
        <p className="text-small text-[var(--text-tertiary)]">{t('calendar.lead.task')}</p>
        {tasks === undefined ? (
          <LeadSkeleton />
        ) : task ? (
          <>
            <p
              className={`mt-1.5 type-h1 type-figure ${taskDays != null && taskDays < 0 ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}
            >
              {proximity(t, taskDays)}
            </p>
            <Link
              to={taskRoute(task)}
              className="mt-2 block type-small font-medium text-[var(--text-primary)] line-clamp-2 hover:underline underline-offset-2"
            >
              <span className="font-mono text-[var(--text-secondary)] mr-1.5">{task.gri_code}</span>
              {itemLabel(task, i18n.language)}
            </Link>
            <p className="mt-1 text-caption text-[var(--text-tertiary)] tabular-nums">
              {f.date(task.due_date, { style: 'long' })}
            </p>
          </>
        ) : (
          <p className="mt-1.5 type-small text-[var(--text-secondary)]">{t('calendar.lead.noTask')}</p>
        )}
      </motion.div>
    </motion.section>
  )
}

function proximity(t: TFunction, days: number | null | undefined): string {
  if (days == null) return '—'
  if (days === 0) return t('calendar.lead.today')
  if (days < 0) return t('calendar.lead.overdue', { count: -days })
  return t('calendar.lead.daysLeft', { count: days })
}

function LeadSkeleton() {
  return (
    <div className="mt-2 space-y-2.5">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-3 w-24" />
    </div>
  )
}
