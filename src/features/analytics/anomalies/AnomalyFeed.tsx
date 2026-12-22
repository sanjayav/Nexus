import { useState } from 'react'
import { ArrowRight, ArrowUpRight, RotateCw, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Anomaly, AnomalyScope, AnomalySeverity } from '../../../lib/api/anomalies'
import { errorMessage } from '../../../lib/http/client'
import { itemLabel } from '../../../lib/itemLabel'
import { Button, SegmentedControl, SkeletonLines, StateBoundary, Tooltip, notify } from '../../../ui'
import { SEVERITY_VAR, keyOf, sevKey } from './model'
import ReasonDialog from '../../../components/shared/ReasonDialog'
import { SeverityPill } from './parts'
import { useAnomalyScan, useRestoreAnomaly, useSuppressAnomaly } from './queries'

/**
 * Every flagged disclosure in a scope, severity-filterable. Approvers can
 * suppress a flag with a reason (nothing is deleted) and restore it later.
 */
export default function AnomalyFeed({
  scope,
  limit,
  title,
  canSuppress,
}: {
  scope: AnomalyScope
  limit: number
  title: string
  canSuppress: boolean
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<AnomalySeverity | 'all'>('all')
  const [showSuppressed, setShowSuppressed] = useState(false)
  const [suppressing, setSuppressing] = useState<Anomaly | null>(null)
  const q = useAnomalyScan(scope, { includeSuppressed: showSuppressed, limit })
  const suppress = useSuppressAnomaly()
  const restore = useRestoreAnomaly()

  const s = q.data?.summary
  const anomalies = (q.data?.anomalies ?? []).filter((a) => filter === 'all' || a.severity === filter)

  const onRestore = (a: Anomaly) =>
    restore.mutate(
      { assignmentId: a.assignment_id, type: a.anomaly_type },
      {
        onSuccess: () => notify.success(t('anomalyPage.feedWidget.restoredToast')),
        onError: (e) => notify.error(t('anomalyPage.feedWidget.restoreFailed'), { description: errorMessage(e) }),
      },
    )

  return (
    <div className="surface-paper overflow-hidden">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:items-center">
        <div className="min-w-0">
          <h3 className="type-h3 text-[var(--text-primary)]">{title}</h3>
          {s && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-[var(--text-tertiary)]">
              {s.total === 0 && <span>{t('anomalyPage.feedWidget.noneDetected')}</span>}
              {s.critical > 0 && (
                <span className="font-medium text-[var(--status-danger)]">
                  {t('anomalyPage.feedWidget.critical', { count: s.critical })}
                </span>
              )}
              {s.warn > 0 && (
                <span className="font-medium text-[var(--status-warning)]">
                  {t('anomalyPage.feedWidget.warn', { count: s.warn })}
                </span>
              )}
              {s.info > 0 && <span>{t('anomalyPage.feedWidget.info', { count: s.info })}</span>}
              {s.suppressed_total > 0 && (
                <button
                  type="button"
                  className="underline underline-offset-2 hover:text-[var(--text-primary)]"
                  onClick={() => setShowSuppressed((v) => !v)}
                >
                  {t(
                    showSuppressed ? 'anomalyPage.feedWidget.hideSuppressed' : 'anomalyPage.feedWidget.showSuppressed',
                    { count: s.suppressed_total },
                  )}
                </button>
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          {s && (
            <SegmentedControl
              size="sm"
              aria-label={t('anomalyPage.filters.severity')}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('common.all') },
                { value: 'critical', label: t('anomalyPage.feedWidget.tabCrit') },
                { value: 'warn', label: t('anomalyPage.feedWidget.tabWarn') },
                { value: 'info', label: t('anomalyPage.feedWidget.tabInfo') },
              ]}
            />
          )}
          <Tooltip content={t('anomalyPage.feedWidget.refresh')}>
            <Button
              variant="ghost"
              size="sm"
              className="w-8 px-0"
              aria-label={t('anomalyPage.feedWidget.refreshAria')}
              onClick={() => void q.refetch()}
              icon={<RotateCw className={`h-4 w-4 ${q.isFetching && q.data ? 'animate-spin' : ''}`} aria-hidden />}
            />
          </Tooltip>
        </div>
      </header>

      <StateBoundary
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        hasData={q.data !== undefined}
        compact
        empty={anomalies.length === 0}
        skeleton={
          <div className="p-5">
            <SkeletonLines lines={4} />
          </div>
        }
        emptyState={
          filter !== 'all'
            ? {
                variant: 'filtered',
                title: t('anomalyPage.feedWidget.noneAt', { severity: t(`anomalyPage.severity.${filter}`) }),
                onClearFilters: () => setFilter('all'),
                density: 'compact',
              }
            : {
                variant: 'cleared',
                title: t('anomalyPage.feedWidget.noneDetectedTitle'),
                body: t('anomalyPage.feedWidget.allClear'),
                density: 'compact',
              }
        }
      >
        <ul className="divide-y divide-[var(--border-subtle)]">
          {anomalies.slice(0, limit).map((a) => {
            const sev = sevKey(a.severity)
            return (
              <li
                key={keyOf(a)}
                className={`group relative flex items-start gap-3 px-5 py-3.5 transition-colors duration-micro hover:bg-[var(--bg-hover)] ${a.suppressed ? 'opacity-60' : ''}`}
              >
                <span
                  className="absolute bottom-3 left-0 top-3 w-0.5 rounded-r-full"
                  style={{ background: SEVERITY_VAR[sev] }}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityPill severity={sev} size="sm" />
                    <span className="text-caption text-[var(--text-tertiary)]">
                      {t(`anomalyPage.feedWidget.types.${a.anomaly_type}`, { defaultValue: a.anomaly_type })}
                    </span>
                    <span className="text-caption font-medium tabular-nums text-[var(--text-secondary)]">
                      {a.gri_code}
                    </span>
                    <span className="truncate text-caption text-[var(--text-tertiary)]">{a.entity_name}</span>
                  </div>
                  <p className="mt-1.5 text-small font-medium text-[var(--text-primary)]">{a.headline}</p>
                  <p className="mt-0.5 line-clamp-2 text-caption text-[var(--text-secondary)]">
                    {a.detail || itemLabel(a, i18n.language)}
                  </p>
                  {a.suppressed && (
                    <p className="mt-2 text-caption text-[var(--text-tertiary)]">
                      {t('anomalyPage.feedWidget.suppressedBy', { by: a.suppressed.by, reason: a.suppressed.reason })}
                    </p>
                  )}
                </div>
                <div className="flex flex-shrink-0 items-center gap-0.5 transition-opacity duration-micro sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                  <Tooltip content={t('anomalyPage.feedWidget.openDisclosure')}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-8 px-0"
                      aria-label={t('anomalyPage.feedWidget.openDisclosure')}
                      onClick={() => navigate(`/data/entry/${a.assignment_id}`)}
                      icon={<ArrowUpRight className="h-4 w-4" />}
                    />
                  </Tooltip>
                  {canSuppress &&
                    (a.suppressed ? (
                      <Tooltip content={t('anomalyPage.feedWidget.restoreTitle')}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-8 px-0"
                          aria-label={t('anomalyPage.feedWidget.restore')}
                          onClick={() => onRestore(a)}
                          icon={<RotateCw className="h-4 w-4" />}
                        />
                      </Tooltip>
                    ) : (
                      <Tooltip content={t('anomalyPage.feedWidget.suppressTitle')}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-8 px-0"
                          aria-label={t('anomalyPage.feedWidget.suppress')}
                          onClick={() => setSuppressing(a)}
                          icon={<X className="h-4 w-4" />}
                        />
                      </Tooltip>
                    ))}
                </div>
              </li>
            )
          })}
          {anomalies.length > limit && (
            <li className="p-4 text-center">
              <Link
                to="/data/anomalies"
                className="inline-flex items-center gap-1 text-caption font-medium text-[var(--color-brand)] hover:underline"
              >
                {t('anomalyPage.feedWidget.seeAll', { count: anomalies.length })}{' '}
                <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            </li>
          )}
        </ul>
      </StateBoundary>

      <ReasonDialog
        open={suppressing !== null}
        title={t('anomalyPage.feedWidget.suppressAnomaly')}
        subject={suppressing?.headline}
        body={t('anomalyPage.feedWidget.suppressBody')}
        label={t('anomalyPage.feedWidget.reason')}
        placeholder={t('anomalyPage.feedWidget.reasonPlaceholder')}
        confirmLabel={t('anomalyPage.feedWidget.suppress')}
        onCancel={() => setSuppressing(null)}
        onConfirm={async (reason) => {
          if (!suppressing) return
          await suppress.mutateAsync({
            assignmentId: suppressing.assignment_id,
            type: suppressing.anomaly_type,
            reason,
          })
          setSuppressing(null)
          notify.success(t('anomalyPage.feedWidget.suppressedToast'))
        }}
      />
    </div>
  )
}
