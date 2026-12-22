import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Eye, ShieldCheck } from 'lucide-react'
import JourneyBar from '../../components/JourneyBar'
import { useCanOpen } from '../../lib/routeAccess'
import { Banner, Button, PageHeader, Section, Skeleton, SkeletonLedger, StateBoundary } from '../../ui'
import HubLead from './hub/HubLead'
import QueuePanel from './hub/QueuePanel'
import EntityProgressTable from './hub/EntityProgressTable'
import { useWorkflowHub } from './hub/useWorkflowHub'

/**
 * Workflow hub (/workflow) — the pipeline of the open reporting cycle.
 *
 *   Lead      share approved, every assignment by stage (not started →
 *             in progress → sent back → submitted → reviewed → approved)
 *   Waiting   the review and approval queues, oldest first, with who is
 *             waiting and on whom; links only where the user may go
 *   Entities  progress per entity, least finished first
 */
export default function Workflow() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const can = useCanOpen()
  const { framework, model, widened, coverage, entityName, loading, error, retry } = useWorkflowHub()
  const reviewTo = can('/workflow/review') ? '/workflow/review' : null
  const approvalTo = can('/workflow/approval') ? '/workflow/approval' : null
  const assignTo = can('/admin/assignments') ? '/admin/assignments' : null

  return (
    <div>
      <PageHeader
        journey={<JourneyBar variant="compact" highlight="approve" />}
        title={model?.year ? t('workflowPage.title', { year: model.year }) : t('workflowPage.titlePlain')}
        description={t('workflowPage.subtitle')}
        actions={
          <>
            {reviewTo && (
              <Button
                variant="secondary"
                icon={<Eye className="h-4 w-4" aria-hidden />}
                onClick={() => navigate(reviewTo)}
              >
                {t('workflowPage.reviewQueue')}
              </Button>
            )}
            {approvalTo && (
              <Button
                variant="secondary"
                icon={<ShieldCheck className="h-4 w-4" aria-hidden />}
                onClick={() => navigate(approvalTo)}
              >
                {t('workflowPage.approvalQueue')}
              </Button>
            )}
          </>
        }
      />

      <StateBoundary
        loading={loading}
        error={error}
        hasData={model !== null}
        onRetry={retry}
        empty={model?.total === 0}
        emptyState={{
          art: 'noData',
          title: t('workflowPage.empty.title', { framework: framework.code }),
          body: assignTo ? t('workflowPage.empty.bodyAdmin') : t('workflowPage.empty.body'),
          cta: assignTo ? { label: t('workflowPage.empty.cta'), to: assignTo } : undefined,
        }}
        errorState={{ title: t('workflowPage.unableToLoad'), body: t('workflowPage.unableToLoadBody') }}
        skeleton={
          <div className="space-y-6">
            <Skeleton height={260} rounded="lg" className="block" />
            <SkeletonLedger items={2} />
          </div>
        }
      >
        {() =>
          model && (
            <div className="space-y-10">
              <div className="space-y-4">
                {widened && <Banner tone="info" title={t('workflowPage.widened', { framework: framework.code })} />}
                <HubLead model={model} />
                {coverage && coverage.unassigned > 0 && (
                  <Banner
                    tone="neutral"
                    title={t('workflowPage.unassigned', { count: coverage.unassigned, required: coverage.required })}
                    action={
                      assignTo && (
                        <Button size="xs" variant="secondary" onClick={() => navigate(assignTo)}>
                          {t('workflowPage.empty.cta')}
                        </Button>
                      )
                    }
                  />
                )}
              </div>

              <Section title={t('workflowPage.waitingTitle')} description={t('workflowPage.waitingBody')}>
                <div className="grid gap-4 lg:grid-cols-2">
                  <QueuePanel kind="review" items={model.reviewQueue} entityName={entityName} to={reviewTo} />
                  <QueuePanel kind="approval" items={model.approvalQueue} entityName={entityName} to={approvalTo} />
                </div>
              </Section>

              <Section title={t('workflowPage.entitiesTitle')} description={t('workflowPage.entitiesBody')}>
                <EntityProgressTable rows={model.entities} entityName={entityName} />
              </Section>
            </div>
          )
        }
      </StateBoundary>
    </div>
  )
}
