import { useTranslation } from 'react-i18next'
import { StatLedger } from '../../../ui'
import type { AssignmentSummary, StatusFilter } from './model'

/**
 * The KPI row: how much is assigned, what nobody owns yet, what is late and
 * how much is signed off. Each figure is a shortcut to the matching slice.
 */
export default function AssignmentStats({
  summary,
  framework,
  coverageLoading,
  onStatus,
  onUnassigned,
}: {
  summary: AssignmentSummary
  framework: string
  coverageLoading: boolean
  onStatus: (s: StatusFilter) => void
  onUnassigned: () => void
}) {
  const { t } = useTranslation()
  const { total, unassigned, disclosures, overdue, maxDaysLate, approved, approvedPct, assignees } = summary

  return (
    <StatLedger
      className="mb-8"
      aria-label={t('assignments.stats.aria')}
      items={[
        {
          id: 'total',
          label: t('assignments.stats.total'),
          value: total,
          tone: 'neutral',
          hint: assignees ? t('assignments.stats.totalHint', { count: assignees }) : t('assignments.stats.totalNone'),
          onClick: () => onStatus('all'),
        },
        {
          id: 'unassigned',
          label: t('assignments.stats.unassigned'),
          value: unassigned,
          loading: coverageLoading,
          tone: unassigned ? 'warning' : 'success',
          hint:
            disclosures === null
              ? t('assignments.stats.unassignedUnknown')
              : t('assignments.stats.unassignedHint', { count: disclosures, framework }),
          onClick: onUnassigned,
        },
        {
          id: 'overdue',
          label: t('assignments.stats.overdue'),
          value: overdue,
          tone: overdue ? 'danger' : 'neutral',
          hint: overdue
            ? t('assignments.stats.overdueHint', { count: maxDaysLate })
            : t('assignments.stats.overdueNone'),
          onClick: () => onStatus('overdue'),
        },
        {
          id: 'approved',
          label: t('assignments.stats.approvedShare'),
          value: total ? approvedPct : null,
          unit: total ? '%' : undefined,
          tone: 'success',
          hint: total ? t('assignments.stats.approvedHint', { approved, total }) : t('assignments.stats.approvedNone'),
          onClick: () => onStatus('approved'),
        },
      ]}
    />
  )
}
