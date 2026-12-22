import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen } from 'lucide-react'
import { ButtonLink, PageHeader, StatusPill } from '../../../ui'
import type { ReportDetail } from '../api'
import { REPORT_STATE_TONE, yearLabel } from '../present'
import ReportLifecycle from '../components/ReportLifecycle'

/**
 * The report's identity and where it stands: title (the page's only H1),
 * the state badge, owner and progress, and the lifecycle stepper that stays
 * on screen in every state.
 */
export default function BuilderHeader({ d, presence }: { d: ReportDetail; presence?: ReactNode }) {
  const { t, i18n } = useTranslation()
  const r = d.report
  const final = d.sections.filter((s) => s.status === 'final').length
  return (
    <PageHeader
      breadcrumbs={[
        { label: t('reports.home.title'), to: '/reports' },
        {
          label: `${yearLabel(r.year, i18n.language)} · ${t(`reports.frameworks.${r.frameworkId}`, { defaultValue: r.frameworkId.toUpperCase() })}`,
        },
      ]}
      title={r.title}
      meta={
        <>
          <span data-testid="report-state">
            <StatusPill tone={REPORT_STATE_TONE[r.state]}>{t(`reports.state.${r.state}`)}</StatusPill>
          </span>
          {presence}
        </>
      }
      description={t('reports.builder.summary', { owner: r.ownerName ?? '—', final, total: d.sections.length })}
      actions={
        <ButtonLink to={`/reports/${r.id}/read`} icon={<BookOpen className="h-4 w-4" />}>
          {t('reports.builder.preview')}
        </ButtonLink>
      }
      divided
    >
      <div className="pb-5 overflow-x-auto">
        <ReportLifecycle state={r.state} />
      </div>
    </PageHeader>
  )
}
