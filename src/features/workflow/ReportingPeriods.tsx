import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePeriods } from '../../lib/queries'
import { useFramework } from '../../lib/frameworks'
import { FrameworkBadge } from '../../components/FrameworkBadge'
import JourneyBar from '../../components/JourneyBar'
import { Button, PageHeader, Section, Skeleton, SkeletonCard, StateBoundary } from '../../ui'
import { leadPeriod, sortPeriods } from './periods/lifecycle'
import PeriodLead from './periods/PeriodLead'
import PeriodList from './periods/PeriodList'
import NewPeriodSheet from './periods/NewPeriodSheet'
import { usePeriodActions } from './periods/usePeriodActions'

/**
 * Reporting cycle management. A period is the unit of reporting — FY2026 say.
 * Lifecycle: setup → active → locked → published → archived. The cycle in
 * progress leads the page; every other cycle for the framework follows.
 *
 * `?new=1` opens the create sheet directly so other screens (Reports,
 * My Day) can deep-link their "Create reporting period" call to action.
 */
export default function ReportingPeriods() {
  const { t } = useTranslation()
  const { active: framework } = useFramework()
  const [params, setParams] = useSearchParams()
  const periodsQuery = usePeriods()
  const { transition, busyId } = usePeriodActions()

  const creating = params.get('new') === '1'
  const setCreating = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('new', '1')
    else next.delete('new')
    setParams(next, { replace: true })
  }

  const scoped = useMemo(
    () => sortPeriods((periodsQuery.data ?? []).filter((p) => p.framework_id === framework.id)),
    [periodsQuery.data, framework.id],
  )
  const lead = leadPeriod(scoped)
  const rest = scoped.filter((p) => p.id !== lead?.id)

  return (
    <>
      <PageHeader
        journey={<JourneyBar variant="compact" />}
        title={t('periods.header.title')}
        description={t('periods.header.subtitle')}
        meta={<FrameworkBadge size="md" />}
        actions={
          <Button
            variant={scoped.length > 0 ? 'secondary' : 'primary'}
            onClick={() => setCreating(true)}
            icon={<Plus className="h-4 w-4" aria-hidden />}
          >
            {t('periods.newPeriod')}
          </Button>
        }
      />

      <StateBoundary
        loading={periodsQuery.isPending}
        error={periodsQuery.error}
        onRetry={() => void periodsQuery.refetch()}
        hasData={periodsQuery.data !== undefined}
        empty={scoped.length === 0}
        skeleton={
          <div className="space-y-10">
            <SkeletonCard />
            <div className="space-y-3">
              <Skeleton className="h-5 w-40" />
              <SkeletonCard />
            </div>
          </div>
        }
        errorState={{ title: t('periods.error.title'), body: t('periods.error.body') }}
        emptyState={{
          art: 'setup',
          title: t('periods.empty.title'),
          body: t('periods.empty.body'),
          cta: {
            label: t('periods.empty.cta'),
            onClick: () => setCreating(true),
            icon: <Plus className="h-4 w-4" aria-hidden />,
          },
        }}
      >
        <div className="space-y-10">
          {lead && (
            <PeriodLead period={lead} busy={busyId === lead.id} onTransition={(s) => void transition(lead, s)} />
          )}
          {rest.length > 0 && (
            <Section
              title={lead ? t('periods.list.title') : t('periods.list.archivedTitle')}
              description={t('periods.list.description', { count: rest.length })}
            >
              <PeriodList periods={rest} busyId={busyId} onTransition={(p, s) => void transition(p, s)} />
            </Section>
          )}
        </div>
      </StateBoundary>

      <NewPeriodSheet open={creating} frameworkId={framework.id} onClose={() => setCreating(false)} />
    </>
  )
}
