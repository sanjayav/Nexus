import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarPlus, FilePlus2, PenLine } from 'lucide-react'
import JourneyBar from '../../components/JourneyBar'
import { Banner, Button, EmptyState, PageHeader, Section, Skeleton, StateBoundary, notify } from '../../ui'
import type { ReportList, ReportSummary } from './api'
import { useReportList } from './queries'
import { errorMessage } from './present'
import CreateReportSheet from './components/CreateReportSheet'
import PublishedFiles from './components/PublishedFiles'
import LeadReport from './home/LeadReport'
import ReportLibrary from './home/ReportLibrary'
import AssuranceSection from './home/AssuranceSection'

/** The report that leads the page: one awaiting my signature, else the latest year, else the most recently touched. */
function pickLead(reports: ReportSummary[]): ReportSummary | null {
  return (
    [...reports].sort(
      (a, b) =>
        Number(b.awaitingMySignature) - Number(a.awaitingMySignature) ||
        b.year - a.year ||
        b.updatedAt.localeCompare(a.updatedAt),
    )[0] ?? null
  )
}

/** "+ New report" in the top bar lands here with ?action=new-report. */
function useNewReportParam(list: ReportList | undefined, open: () => void) {
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('action') !== 'new-report' || !list) return
    if (list.can.create) open()
    const next = new URLSearchParams(params)
    next.delete('action')
    setParams(next, { replace: true })
  }, [params, setParams, list, open])
}

function HomeSkeleton() {
  return (
    <div className="space-y-10">
      <Skeleton height={300} rounded="lg" />
      <div className="space-y-3">
        <Skeleton height={20} width={200} />
        <Skeleton height={120} rounded="lg" />
      </div>
    </div>
  )
}

/**
 * /reports — the publish centre: the report that matters now as the lead
 * object (its lifecycle and next step), the library of every report, the
 * files published from locked versions, and assurance engagements.
 */
export default function ReportsHome() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const list = useReportList()
  const [createOpen, setCreateOpen] = useState(false)
  const openCreate = useCallback(() => setCreateOpen(true), [])
  useNewReportParam(list.data, openCreate)

  const data = list.data
  const free = (data?.periods ?? []).filter((p) => !p.has_report)
  const reports = data?.reports ?? []
  const lead = pickLead(reports)
  const waiting = reports.filter((r) => r.awaitingMySignature && r.id !== lead?.id)
  const canCreate = data?.can.create === true

  return (
    <>
      <PageHeader
        journey={<JourneyBar variant="compact" highlight="publish" />}
        title={t('reports.home.title')}
        description={t('reports.home.subtitle')}
        actions={
          canCreate ? (
            <Button
              variant={reports.length === 0 ? 'primary' : 'secondary'}
              icon={<FilePlus2 className="h-4 w-4" />}
              onClick={openCreate}
              disabled={free.length === 0}
              title={free.length === 0 ? t('reports.home.noFreePeriod') : undefined}
            >
              {t('reports.home.create')}
            </Button>
          ) : undefined
        }
      />

      <StateBoundary
        loading={list.isPending}
        error={list.error}
        hasData={data !== undefined}
        onRetry={() => void list.refetch()}
        errorState={{ title: t('reports.home.loadFailed'), body: errorMessage(list.error, t) }}
        skeleton={<HomeSkeleton />}
      >
        <div className="space-y-12">
          {waiting.length > 0 && (
            <Banner tone="warning" icon={<PenLine className="h-4 w-4" />} title={t('reports.home.awaitingTitle')}>
              <ul className="mt-1 space-y-0.5">
                {waiting.map((r) => (
                  <li key={r.id}>
                    <Link
                      to={`/reports/${r.id}?panel=signoff`}
                      className="font-medium text-[var(--text-primary)] underline-offset-4 hover:underline"
                    >
                      {r.title}
                    </Link>{' '}
                    <span className="font-mono text-caption">{r.currentVersion?.label}</span>
                  </li>
                ))}
              </ul>
            </Banner>
          )}

          {lead ? (
            <LeadReport r={lead} />
          ) : (
            <EmptyState
              framed
              art="setup"
              title={t('reports.home.emptyTitle')}
              body={
                canCreate
                  ? free.length > 0
                    ? t('reports.home.emptyBody')
                    : t('reports.home.emptyNoPeriod')
                  : t('reports.home.emptyReader')
              }
              cta={
                canCreate
                  ? free.length > 0
                    ? { label: t('reports.home.create'), onClick: openCreate, icon: <FilePlus2 className="h-4 w-4" /> }
                    : {
                        label: t('reports.home.createPeriod'),
                        to: '/admin/periods',
                        icon: <CalendarPlus className="h-4 w-4" />,
                      }
                  : undefined
              }
            />
          )}

          {reports.length > 1 && (
            <Section title={t('reports.home.listTitle')} description={t('reports.home.listSubtitle')}>
              <ReportLibrary reports={reports} />
            </Section>
          )}

          <Section title={t('reports.files.title')} description={t('reports.files.subtitle')}>
            <PublishedFiles />
          </Section>

          <AssuranceSection defaultPeriodId={lead?.periodId ?? null} />
        </div>
      </StateBoundary>

      {data && (
        <CreateReportSheet
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          periods={free}
          outline={data.outline}
          onCreated={(id) => {
            setCreateOpen(false)
            notify.success(t('reports.create.done'))
            void navigate(`/reports/${id}`)
          }}
        />
      )}
    </>
  )
}
