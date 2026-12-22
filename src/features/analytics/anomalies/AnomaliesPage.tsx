import { useMemo, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import type { Anomaly, AnomalyStatusValue } from '../../../lib/api/anomalies'
import { useAuth } from '../../../lib/session'
import { hasPermission, resolveRole } from '../../../lib/rbac'
import SavedViewsBar from '../../../components/SavedViewsBar'
import {
  Button,
  MeterList,
  notify,
  PageHeader,
  Section,
  SegmentedControl,
  SkeletonLedger,
  SkeletonTable,
  StateBoundary,
  StatLedger,
} from '../../../ui'
import {
  actionable,
  applySettled,
  countByType,
  execSummary,
  filterAnomalies,
  keyOf,
  scopeForRole,
  statusOf,
  topEntities,
  type ScopeValue,
  type SeverityFilter,
  type StatusFilter,
  type StatusMap,
} from './model'
import { anomalyKeys, useAnomalyScan, useUpdateAnomalyStatus } from './queries'
import TriageList from './TriageList'
import MethodDisclosure from './MethodDisclosure'
import AiNarratives from './AiNarratives'
import AnomalyFeed from './AnomalyFeed'
import ReasonDialog from '../../../components/shared/ReasonDialog'

/**
 * /data/anomalies — everyone can open it; the scope defaults to the role
 * (contributors see their own, plant managers their plant, officers and
 * admins the organisation). Leads with a one-sentence summary for
 * executives, then the severity-first triage queue.
 */
export default function AnomaliesPage() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { user, permissions } = useAuth()
  const { defaultScope, canSeeAll } = scopeForRole(resolveRole(user))
  const canSuppress = hasPermission(permissions, 'workflow.approve')
  const [scope, setScope] = useState<ScopeValue>(defaultScope)
  const [severity, setSeverity] = useState<SeverityFilter>('all')
  const [status, setStatusFilter] = useState<StatusFilter>('all')
  const [statuses, setStatuses] = useState<StatusMap>({})
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [dismissing, setDismissing] = useState<Anomaly[] | null>(null)
  const q = useAnomalyScan(scope, { includeSuppressed: true, limit: 400 })
  const update = useUpdateAnomalyStatus()

  const anomalies = useMemo(() => q.data?.anomalies ?? [], [q.data])
  const rows = useMemo(
    () => filterAnomalies(anomalies, severity, status, statuses),
    [anomalies, severity, status, statuses],
  )
  const s = q.data?.summary
  const exec = execSummary(anomalies, statuses)

  /** One request per anomaly (the API is per key); only the ones that succeed change. Reversible changes offer Undo. */
  const setStatus = async (items: Anomaly[], next: AnomalyStatusValue, note?: string, quiet = false) => {
    const todo = actionable(items, statuses, next)
    if (todo.length === 0) return
    const before = Object.fromEntries(todo.map((a) => [keyOf(a), statusOf(statuses, a)]))
    setBusy(new Set(todo.map(keyOf)))
    const results = await Promise.allSettled(todo.map((a) => update.mutateAsync({ key: keyOf(a), status: next, note })))
    const { ok, failed } = applySettled(statuses, todo, results, next)
    setStatuses((cur) => applySettled(cur, todo, results, next).next)
    setBusy(new Set())
    const undo =
      next === 'dismissed'
        ? undefined
        : () => {
            for (const prev of new Set(Object.values(before)))
              void setStatus(
                todo.filter((a) => before[keyOf(a)] === prev),
                prev,
                undefined,
                true,
              )
          }
    if (failed > 0) {
      const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      notify.error(
        ok > 0
          ? t('anomalyPage.toast.partial', { ok, total: todo.length, failed })
          : t('anomalyPage.errors.statusUpdateFailed'),
        {
          description: first?.reason instanceof Error ? first.reason.message : undefined,
        },
      )
      if (ok === 0) throw new Error(t('anomalyPage.errors.statusUpdateFailed'))
    } else if (!quiet) {
      notify.success(
        todo.length === 1
          ? t(`anomalyPage.toast.${next}`, { title: todo[0].headline })
          : t(`anomalyPage.toast.bulk.${next}`, { count: ok }),
        { undo },
      )
    }
  }

  const pick = (sv: SeverityFilter) => () => {
    setSeverity(sv)
    setStatusFilter('all')
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: t('anomalyPage.breadcrumbs.data') }, { label: t('anomalyPage.breadcrumbs.anomalies') }]}
        eyebrow={t('anomalyPage.header.eyebrow')}
        title={t('anomalyPage.header.title')}
        description={t('anomalyPage.header.description')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              aria-label={t('anomalyPage.scope.aria')}
              value={scope}
              onChange={setScope}
              options={[
                { value: 'mine', label: t('anomalyPage.scope.mine') },
                { value: 'role', label: t('anomalyPage.scope.role') },
                ...(canSeeAll ? [{ value: 'all' as const, label: t('anomalyPage.scope.all') }] : []),
              ]}
            />
            <Button
              variant="secondary"
              title={t('anomalyPage.scanNowTitle')}
              onClick={() => void qc.invalidateQueries({ queryKey: anomalyKeys.all })}
              icon={<RotateCw className={`h-4 w-4 ${q.isFetching && q.data ? 'animate-spin' : ''}`} />}
            >
              {t('anomaly.scanNow')}
            </Button>
          </div>
        }
      />

      <StateBoundary
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        hasData={q.data !== undefined}
        skeleton={
          <div className="space-y-8">
            <SkeletonLedger items={4} />
            <SkeletonTable rows={6} framed />
          </div>
        }
        errorState={{ title: t('anomalyPage.errors.loadTitle') }}
      >
        {() => (
          <div className="space-y-10">
            <div className="space-y-4">
              <p className="max-w-[65ch] text-lead text-[var(--text-secondary)]" data-testid="anomaly-lead">
                {exec.total === 0
                  ? t('anomalyPage.lead.clear')
                  : t('anomalyPage.lead.summary', {
                      count: exec.total,
                      entities: exec.entities,
                      open: exec.open,
                      critical: exec.criticalOpen,
                    })}
              </p>
              {s && (
                <StatLedger
                  aria-label={t('anomalyPage.headline.aria')}
                  items={[
                    {
                      id: 'critical',
                      label: t('anomalyPage.headline.critical'),
                      value: s.critical,
                      tone: s.critical > 0 ? 'danger' : 'neutral',
                      hint: t('anomalyPage.headline.criticalHint'),
                      onClick: pick('critical'),
                    },
                    {
                      id: 'warn',
                      label: t('anomalyPage.headline.warn'),
                      value: s.warn,
                      tone: s.warn > 0 ? 'warning' : 'neutral',
                      hint: t('anomalyPage.headline.warnHint'),
                      onClick: pick('warn'),
                    },
                    {
                      id: 'info',
                      label: t('anomalyPage.headline.info'),
                      value: s.info,
                      tone: 'info',
                      hint: t('anomalyPage.headline.infoHint'),
                      onClick: pick('info'),
                    },
                    {
                      id: 'suppressed',
                      label: t('anomalyPage.headline.suppressed'),
                      value: s.suppressed_total,
                      tone: 'success',
                      hint: t('anomalyPage.headline.suppressedHint'),
                    },
                  ]}
                />
              )}
            </div>

            <SavedViewsBar
              page="anomalies"
              filters={{ scope, severityFilter: severity, statusFilter: status }}
              onApply={(fv: { scope?: ScopeValue; severityFilter?: SeverityFilter; statusFilter?: StatusFilter }) => {
                if (fv.scope) setScope(fv.scope)
                if (fv.severityFilter) setSeverity(fv.severityFilter)
                if (fv.statusFilter) setStatusFilter(fv.statusFilter)
              }}
            />

            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
              <Section
                title={t('anomalyPage.triage.title')}
                description={t('anomalyPage.triage.subtitle')}
                className="min-w-0"
              >
                <TriageList
                  rows={rows}
                  statuses={statuses}
                  busy={busy}
                  severity={severity}
                  status={status}
                  onSeverity={setSeverity}
                  onStatus={setStatusFilter}
                  onClearFilters={() => {
                    setSeverity('all')
                    setStatusFilter('all')
                  }}
                  onSetStatus={(items, next) => setStatus(items, next).catch(() => undefined)}
                  onDismiss={setDismissing}
                />
              </Section>
              <aside className="min-w-0 space-y-4" aria-label={t('anomalyPage.distribution.title')}>
                <MeterList
                  title={t('anomalyPage.distribution.byRuleType')}
                  empty={t('anomalyPage.distribution.empty')}
                  rows={countByType(s).map((r) => ({
                    key: r.type,
                    label: t(`anomalyPage.types.${r.type}`, { defaultValue: r.type }),
                    value: r.count,
                  }))}
                />
                <MeterList
                  title={t('anomalyPage.distribution.topEntities')}
                  empty={t('anomalyPage.distribution.empty')}
                  rows={topEntities(anomalies).map((e) => ({
                    key: e.entity,
                    label: e.entity,
                    value: e.count,
                    ...(e.critical
                      ? { tone: 'danger' as const, note: t('anomalyPage.distribution.crit', { count: e.critical }) }
                      : {}),
                  }))}
                />
                <MethodDisclosure />
              </aside>
            </div>

            <AiNarratives />

            <Section title={t('anomalyPage.feed.title')} description={t('anomalyPage.feed.subtitle')}>
              <AnomalyFeed
                scope={scope}
                limit={100}
                title={t('anomalyPage.feed.feedTitle')}
                canSuppress={canSuppress}
              />
            </Section>
          </div>
        )}
      </StateBoundary>

      <ReasonDialog
        open={dismissing !== null}
        title={t('anomalyPage.dismissModal.title')}
        subject={
          dismissing?.length === 1
            ? dismissing[0].headline
            : t('anomalyPage.dismissModal.bulkSubject', { count: dismissing?.length ?? 0 })
        }
        body={t('anomalyPage.dismissModal.body')}
        label={t('anomalyPage.dismissModal.reasonLabel')}
        placeholder={t('anomalyPage.dismissModal.placeholder')}
        confirmLabel={t('anomalyPage.dismissModal.confirm')}
        onCancel={() => setDismissing(null)}
        onConfirm={async (reason) => {
          if (dismissing) await setStatus(dismissing, 'dismissed', reason)
          setDismissing(null)
        }}
      />
    </div>
  )
}
