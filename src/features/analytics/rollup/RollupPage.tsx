import { useMemo, useState } from 'react'
import { CheckCircle2, FileOutput } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { buildRollup } from '../../../lib/rollup'
import { useOrgData } from '../../../lib/queries'
import { useFramework } from '../../../lib/frameworks'
import { itemLabel } from '../../../lib/itemLabel'
import { splitLabel } from '../../../lib/splitLabel'
import { itemSectionLabel, itemSubsectionLabel } from '../../../components/value-entry/labels'
import { useFmt } from '../../../lib/fmt'
import {
  Banner,
  Button,
  EmptyState,
  NumberTicker,
  PageHeader,
  Skeleton,
  SkeletonTable,
  SplitBar,
  StateBoundary,
  StatusPill,
} from '../../../ui'
import { allIds, defaultQuestion, isFullyApproved, scopeTotals } from './model'
import { useQuestionTree } from './queries'
import QuestionPicker from './QuestionPicker'
import RollupTable from './RollupTable'
import ScopeChart from './ScopeChart'

/**
 * /aggregator — group consolidation. Each plant reports its own figure;
 * subsidiaries consolidate by equity share and the group consolidates its
 * subsidiaries. Leads with consolidated Scope 1/2/3, then one disclosure's
 * group → unit → site tree.
 */
export default function RollupPage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const { active: framework } = useFramework()
  const org = useOrgData()
  const tree = useQuestionTree(framework.id)
  const [pick, setPick] = useState<{ fw: string; id: string } | null>(null)
  const [collapsed, setCollapsed] = useState<{ qid: string | null; ids: ReadonlySet<string> }>({
    qid: null,
    ids: new Set(),
  })

  const questions = useMemo(() => tree.data ?? [], [tree.data])
  const entities = org.data?.entities ?? []
  const assignments = useMemo(() => org.data?.assignments ?? [], [org.data])
  const qid = pick?.fw === framework.id ? pick.id : defaultQuestion(questions, assignments)
  const question = questions.find((q) => q.id === qid)
  const rollup = useMemo(
    () => (qid && org.data ? buildRollup(qid, org.data.entities, org.data.assignments) : null),
    [qid, org.data],
  )
  const scopes = useMemo(
    () => (org.data ? scopeTotals(questions, org.data.entities, org.data.assignments) : []),
    [questions, org.data],
  )
  const withData = useMemo(() => new Set(assignments.map((a) => a.questionId)), [assignments])

  // Every node opens on a new disclosure; collapsing is remembered for that disclosure only.
  const hidden = useMemo<ReadonlySet<string>>(
    () => (collapsed.qid === qid ? collapsed.ids : new Set()),
    [collapsed, qid],
  )
  const expanded = useMemo(() => {
    const ids = rollup ? allIds(rollup) : new Set<string>()
    for (const id of hidden) ids.delete(id)
    return ids
  }, [rollup, hidden])
  const toggle = (id: string) =>
    setCollapsed(() => {
      const ids = new Set(hidden)
      if (ids.has(id)) ids.delete(id)
      else ids.add(id)
      return { qid, ids }
    })
  const select = (id: string) => setPick({ fw: framework.id, id })

  const loading = tree.isPending || (org.loading && !org.data)
  const noEntities = org.data !== null && entities.length === 0

  return (
    <div>
      <PageHeader title={t('rollup.title')} description={t('rollup.intro')} />

      <StateBoundary
        loading={loading}
        error={tree.error ?? org.error}
        onRetry={() => {
          void tree.refetch()
          void org.reload()
        }}
        skeleton={
          <div className="space-y-8">
            <Skeleton className="h-40" rounded="lg" />
            <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <Skeleton className="hidden h-96 lg:block" rounded="lg" />
              <SkeletonTable rows={5} cols={4} framed />
            </div>
          </div>
        }
        errorState={{ title: t('rollup.errorTitle') }}
        empty={!loading && (questions.length === 0 || noEntities)}
        emptyState={
          noEntities
            ? {
                art: 'setup',
                title: t('rollup.empty.noEntitiesTitle'),
                body: t('rollup.empty.noEntitiesBody'),
                cta: { label: t('rollup.empty.noEntitiesCta'), to: '/setup' },
              }
            : {
                art: 'noData',
                title: t('rollup.empty.noQuestionsTitle', { code: framework.code }),
                body: t('rollup.empty.noQuestionsBody'),
              }
        }
      >
        {() => (
          <div className="space-y-10">
            {scopes.length > 0 && <ScopeChart scopes={scopes} selected={qid} onSelect={select} />}

            <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <QuestionPicker questions={questions} selected={qid} withData={withData} onSelect={select} />

              <div className="min-w-0 space-y-6">
                {question && (
                  <section aria-labelledby="rollup-question" className="space-y-4">
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-caption font-semibold tabular-nums text-[var(--text-secondary)]">
                          {question.gri_code}
                        </p>
                        <h2 id="rollup-question" className="type-h2 mt-1 text-balance text-[var(--text-primary)]">
                          {itemLabel(question, i18n.language)}
                        </h2>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-[var(--text-tertiary)]">
                          <span>
                            {itemSectionLabel(t, question)} · {itemSubsectionLabel(t, question)}
                          </span>
                          {question.unit && <span>{t('rollup.unit', { unit: f.unit(question.unit) })}</span>}
                          {question.scope_split && <span>{splitLabel(t, question.scope_split)}</span>}
                        </p>
                      </div>
                      <div className="flex-shrink-0 sm:text-right">
                        <p className="text-caption font-medium text-[var(--text-tertiary)]">{t('rollup.groupTotal')}</p>
                        {rollup?.cumulative != null ? (
                          <p className="mt-0.5 flex items-baseline gap-1.5 sm:justify-end" data-testid="rollup-total">
                            <NumberTicker
                              value={rollup.cumulative}
                              format={(n) => f.exact(n)}
                              className="type-display type-figure text-[var(--text-primary)]"
                            />
                            {rollup.unit && (
                              <span className="text-small font-medium text-[var(--text-tertiary)]">
                                {f.unit(rollup.unit)}
                              </span>
                            )}
                          </p>
                        ) : (
                          <p className="mt-1 text-small text-[var(--text-tertiary)]">{t('rollup.noValueYet')}</p>
                        )}
                      </div>
                    </div>
                    {rollup && (
                      <div>
                        <div className="mb-2.5 flex flex-wrap items-center gap-2">
                          <StatusPill status="approved" size="sm">
                            {t('rollup.chips.approved')} · {f.number(rollup.approved)}
                          </StatusPill>
                          <StatusPill status="submitted" size="sm">
                            {t('rollup.chips.inReview')} · {f.number(rollup.submitted)}
                          </StatusPill>
                          <StatusPill status="not_started" size="sm">
                            {t('rollup.chips.outstanding')} · {f.number(rollup.notStarted)}
                          </StatusPill>
                          <span className="ml-auto text-caption tabular-nums text-[var(--text-tertiary)]">
                            {t('rollup.approvedOf', { approved: rollup.approved, assigned: rollup.assigned })}
                          </span>
                        </div>
                        <SplitBar
                          total={Math.max(rollup.assigned, 1)}
                          aria-label={t('rollup.approvedOf', { approved: rollup.approved, assigned: rollup.assigned })}
                          segments={[
                            { id: 'approved', value: rollup.approved, color: 'var(--chart-s1)' },
                            { id: 'review', value: rollup.submitted, color: 'var(--chart-s3)' },
                          ]}
                        />
                      </div>
                    )}
                  </section>
                )}

                {rollup ? (
                  <RollupTable root={rollup} expanded={expanded} onToggle={toggle} />
                ) : (
                  <div className="surface-paper">
                    <EmptyState art="noData" title={t('rollup.pickQuestion')} body={t('rollup.pickHint')} />
                  </div>
                )}

                {isFullyApproved(rollup) && (
                  <Banner
                    tone="success"
                    icon={<CheckCircle2 />}
                    title={t('rollup.fullyApproved.title')}
                    action={
                      <Button icon={<FileOutput className="h-4 w-4" />} onClick={() => navigate('/reports')}>
                        {t('rollup.fullyApproved.cta')}
                      </Button>
                    }
                  >
                    {t('rollup.fullyApproved.body')}
                  </Banner>
                )}
              </div>
            </div>
          </div>
        )}
      </StateBoundary>
    </div>
  )
}
