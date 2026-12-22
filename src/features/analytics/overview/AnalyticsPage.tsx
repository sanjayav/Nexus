import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Factory, Scale, Target as TargetIcon, TrendingUp } from 'lucide-react'
import { useFramework } from '../../../lib/frameworks'
import { useOrgData } from '../../../lib/queries'
import { useFmt } from '../../../lib/fmt'
import { FrameworkBadge } from '../../../components/FrameworkBadge'
import { frameworkName } from '../../../lib/frameworks'
import {
  EmptyState,
  PageHeader,
  Section,
  SkeletonCard,
  SkeletonLedger,
  StatLedger,
  StateBoundary,
  type StatLedgerItem,
} from '../../../ui'
import ScopeBars from '../components/ScopeBars'
import { computeTargetGap, scopesCovered } from '../components/targetGap'
import useEmissionsActuals, { actualsFor } from '../components/useEmissionsActuals'
import { useTargets } from '../targets/queries'
import { useMateriality } from '../materiality/queries'
import {
  comparableAssignments,
  computeCoverage,
  computeDqi,
  computePlantScores,
  computeScopeSplit,
  computeVariance,
  scoreTone,
} from './model'
import { useHistoricals } from './queries'
import DqiPanel from './DqiPanel'
import useScoreLabel from './useScoreLabel'
import VarianceTable from './VarianceTable'
import PlantScorecard from './PlantScorecard'
import MaterialityCoverage from './MaterialityCoverage'
import UnlockChecklist, { type UnlockItem } from './UnlockChecklist'
import TargetPanel from './TargetPanel'

/**
 * Analytics — every figure is computed from live org data (see ./model).
 * Summary line → ledger → data quality → target and emissions → year-on-year
 * movement → sites and material topics. Panels without data collapse into
 * one "Unlock more analytics" checklist instead of empty cards.
 */
export default function AnalyticsPage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const scoreLabel = useScoreLabel()
  const { active: framework } = useFramework()
  const { data: orgData, loading, error, reload } = useOrgData()
  const targets = useTargets()
  const materiality = useMateriality()

  const assignments = useMemo(
    () => (orgData ? orgData.assignments.filter((a) => a.framework_id === framework.id) : []),
    [orgData, framework.id],
  )
  const entities = useMemo(() => orgData?.entities ?? [], [orgData])
  const questionIds = useMemo(() => comparableAssignments(assignments).map((a) => a.questionId), [assignments])
  const { byQuestion } = useHistoricals(questionIds)
  const actuals = useEmissionsActuals(orgData ? assignments : null)

  const dqi = useMemo(() => computeDqi(assignments, byQuestion), [assignments, byQuestion])
  const variance = useMemo(() => computeVariance(assignments, byQuestion), [assignments, byQuestion])
  const plants = useMemo(() => computePlantScores(entities, assignments), [entities, assignments])
  const scopeSplit = useMemo(() => computeScopeSplit(entities, assignments), [entities, assignments])
  const coverage = useMemo(
    () => computeCoverage(materiality.data?.topics ?? [], assignments, framework.id),
    [materiality.data, assignments, framework.id],
  )
  const targetGap = useMemo(() => {
    const list = targets.data ?? []
    const tg = list.find((x) => x.kind === 'sbti_near_term') ?? list.at(0)
    return tg ? computeTargetGap(tg, actualsFor(actuals.history, scopesCovered(tg.scope_coverage))) : null
  }, [targets.data, actuals.history])

  const flagged = variance.filter((r) => r.flag === 'warn').length
  const compared = variance.filter((r) => r.delta != null).length
  const coveredTopics = coverage.filter((r) => r.coveragePct === 100).length

  const unlock: UnlockItem[] = [
    { key: 'target', done: !!targetGap, to: '/admin/targets', icon: TargetIcon },
    { key: 'emissions', done: scopeSplit.length > 0, to: '/workflow/approval', icon: Factory },
    { key: 'variance', done: variance.length > 0, to: '/my-tasks', icon: TrendingUp },
    { key: 'materiality', done: coverage.length > 0, to: '/admin/materiality', icon: Scale },
  ]

  const ledger: StatLedgerItem[] = [
    {
      id: 'dqi',
      label: t('analytics.ledger.dqi'),
      value: dqi?.composite ?? null,
      tone: dqi ? scoreTone(dqi.composite) : 'neutral',
      hint: dqi ? scoreLabel(dqi.composite) : t('analytics.ledger.noData'),
    },
    {
      id: 'approved',
      label: t('analytics.ledger.approved'),
      value: dqi?.counts.approved ?? 0,
      hint: t('analytics.ledger.ofTotal', { total: f.number(dqi?.counts.total ?? 0) }),
    },
    {
      id: 'gap',
      label: t('analytics.ledger.gap'),
      value: targetGap?.gap != null ? Math.abs(targetGap.gap) : null,
      format: 'compact',
      unit: targetGap?.gap != null ? f.unit(targetGap.target.baseline_unit || 'tCO2e') : undefined,
      tone: targetGap?.gap == null ? 'neutral' : targetGap.gap > 0 ? 'danger' : 'success',
      hint:
        targetGap?.gap == null
          ? targetGap
            ? t('analytics.target.noActuals')
            : t('analytics.ledger.noTarget')
          : targetGap.gap > 0
            ? t('analytics.ledger.abovePathway')
            : t('analytics.ledger.belowPathway'),
      to: targetGap ? undefined : '/admin/targets',
    },
    {
      id: 'variance',
      label: t('analytics.ledger.variance'),
      value: flagged,
      tone: compared === 0 ? 'neutral' : flagged > 0 ? 'warning' : 'success',
      hint:
        compared > 0
          ? t('analytics.ledger.varianceHint', { count: compared })
          : variance.length > 0
            ? t('analytics.ledger.noBaseline')
            : t('analytics.ledger.noData'),
    },
    {
      id: 'topics',
      label: t('analytics.ledger.topics'),
      value: coverage.length ? `${f.number(coveredTopics)} / ${f.number(coverage.length)}` : '—',
      tone: coverage.length > 0 && coveredTopics === coverage.length ? 'success' : 'neutral',
      hint: coverage.length > 0 ? t('analytics.ledger.topicsHint') : t('analytics.ledger.noTopics'),
      to: '/admin/materiality',
    },
  ]

  const fwName = frameworkName(framework, i18n.language)
  const summary = dqi
    ? [
        t('analytics.summary.quality', {
          score: dqi.composite,
          label: scoreLabel(dqi.composite),
          approved: f.number(dqi.counts.approved),
          total: f.number(dqi.counts.total),
        }),
        compared > 0
          ? flagged > 0
            ? t('analytics.summary.flags', { count: flagged })
            : t('analytics.summary.flagsNone')
          : null,
      ]
        .filter(Boolean)
        .join(i18n.language.startsWith('zh') ? '' : ' ')
    : t('analytics.summary.noData', { framework: fwName })

  return (
    <div className="space-y-10">
      <PageHeader
        variant="hero"
        eyebrow={t('analytics.header.eyebrow')}
        title={t('analytics.header.title')}
        description={t('analytics.header.subtitle')}
        actions={<FrameworkBadge size="md" />}
      />

      <StateBoundary
        loading={loading}
        error={error}
        onRetry={reload}
        hasData={!!orgData}
        skeleton={
          <div className="space-y-6">
            <SkeletonLedger items={5} />
            <SkeletonCard />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          </div>
        }
        errorState={{ title: t('analytics.error.title'), body: t('analytics.error.body') }}
      >
        <div className="space-y-10">
          <div className="space-y-4">
            <p
              className="max-w-3xl text-body text-[var(--text-secondary)]"
              data-testid="analytics-summary"
              aria-live="polite"
            >
              {summary}
            </p>
            <StatLedger items={ledger} aria-label={t('analytics.ledger.aria')} />
          </div>

          <Section title={t('analytics.dqi.title')} description={t('analytics.dqi.subtitle')}>
            {dqi ? (
              <DqiPanel dqi={dqi} />
            ) : (
              <div className="surface-paper">
                <EmptyState
                  art="noData"
                  title={t('analytics.dqi.emptyTitle')}
                  body={t('analytics.dqi.emptyBody')}
                  cta={{ label: t('analytics.dqi.emptyCta'), to: '/my-tasks' }}
                />
              </div>
            )}
          </Section>

          {unlock.some((u) => !u.done) && <UnlockChecklist items={unlock} />}

          {(targetGap || scopeSplit.length > 0) && (
            <Section title={t('analytics.pathway.title')} description={t('analytics.pathway.subtitle')} divided>
              <div className={`grid grid-cols-1 gap-4 ${targetGap && scopeSplit.length > 0 ? 'lg:grid-cols-2' : ''}`}>
                {targetGap && <TargetPanel gap={targetGap} />}
                {scopeSplit.length > 0 && (
                  <ScopeBars
                    rows={scopeSplit}
                    title={t('analytics.emissions.title')}
                    subtitle={t('analytics.emissions.subtitle')}
                    footnote={t('analytics.emissions.footnote')}
                  />
                )}
              </div>
            </Section>
          )}

          {variance.length > 0 && (
            <Section title={t('analytics.variance.title')} description={t('analytics.variance.subtitle')} divided>
              <VarianceTable rows={variance} />
            </Section>
          )}

          {(plants.length > 0 || coverage.length > 0) && (
            <Section title={t('analytics.performance.title')} description={t('analytics.performance.subtitle')} divided>
              <div
                className={`grid grid-cols-1 gap-6 ${plants.length > 0 && coverage.length > 0 ? 'lg:grid-cols-2' : ''}`}
              >
                {plants.length > 0 && <PlantScorecard rows={plants} />}
                {coverage.length > 0 && <MaterialityCoverage rows={coverage} />}
              </div>
            </Section>
          )}
        </div>
      </StateBoundary>
    </div>
  )
}
