import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Button, PageHeader, Section, SkeletonCard, StateBoundary } from '../../ui'
import TaskCalendar, { type CalendarMarker } from './components/TaskCalendar'
import CalendarLead from './calendar/CalendarLead'
import FilingDeadlines from './calendar/FilingDeadlines'
import { useMyTaskScope } from './hooks/useMyTaskScope'
import { useRegulatoryDeadlines } from './queries'

/**
 * Calendar (/work/calendar) — every deadline in one place.
 *
 *   Lead      the next filing deadline that applies and the user's next task
 *   Month     task due dates with the applicable filing dates flagged; a day
 *             with tasks opens My Tasks filtered to it (?day=)
 *   Filings   China and global deadlines, filtered by region
 */
export default function WorkCalendar() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const reg = useRegulatoryDeadlines()
  const { query: mine, tasks } = useMyTaskScope()

  const markers = useMemo<CalendarMarker[]>(
    () =>
      (reg.data ?? [])
        .filter((i) => i.highlighted && i.due_date)
        .map((i) => ({ id: i.id, date: i.due_date ?? '', label: i.title })),
    [reg.data],
  )

  return (
    <div>
      <PageHeader
        title={t('calendar.title')}
        description={t('calendar.description')}
        actions={
          <Button
            variant="secondary"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            iconPosition="right"
            onClick={() => navigate('/my-tasks')}
          >
            {t('calendar.openMyTasks')}
          </Button>
        }
      />

      <div className="space-y-10">
        <CalendarLead filings={reg.data} tasks={mine.data ? tasks : undefined} />

        <Section title={t('calendar.tasksTitle')} description={t('calendar.tasksBody')}>
          <StateBoundary
            loading={mine.isPending}
            error={mine.error}
            hasData={mine.data !== undefined}
            onRetry={() => void mine.refetch()}
            empty={mine.data !== undefined && tasks.length === 0 && markers.length === 0}
            emptyState={{
              art: 'noData',
              framed: true,
              title: t('calendar.noTasksTitle'),
              body: t('calendar.noTasksBody'),
              cta: { label: t('calendar.openMyTasks'), to: '/my-tasks' },
            }}
            skeleton={<SkeletonCard className="h-[30rem]" />}
          >
            <TaskCalendar assignments={tasks} markers={markers} onPickDay={(iso) => navigate(`/my-tasks?day=${iso}`)} />
          </StateBoundary>
        </Section>

        <FilingDeadlines
          items={reg.data}
          loading={reg.isPending}
          error={reg.error}
          onRetry={() => void reg.refetch()}
        />
      </div>
    </div>
  )
}
