import { useTranslation } from 'react-i18next'
import { StatLedger } from '../../../ui'
import type { AssignmentStatus } from '../api'
import type { SheetProgress } from './model'

/** The caller's workload at a glance: what is still theirs, with review, approved, sent back. */
export default function SheetSummary({
  progress,
  loading,
  onStatus,
}: {
  progress: SheetProgress | null
  loading: boolean
  /** Filter the grid to one status (the approved and sent-back figures are clickable). */
  onStatus: (s: AssignmentStatus) => void
}) {
  const { t } = useTranslation()
  const p = progress
  return (
    <StatLedger
      className="mb-8"
      loading={loading}
      aria-label={t('dataEntry.sheet.summary.aria')}
      items={[
        {
          id: 'open',
          label: t('dataEntry.sheet.summary.open'),
          value: p?.open ?? null,
          tone: p && p.open > 0 ? 'brand' : 'neutral',
          hint: p ? t('dataEntry.sheet.summary.filled', { filled: p.filled, total: p.total }) : undefined,
        },
        {
          id: 'review',
          label: t('dataEntry.sheet.summary.inReview'),
          value: p?.inReview ?? null,
          tone: 'info',
          hint: t('dataEntry.sheet.summary.inReviewHint'),
        },
        {
          id: 'approved',
          label: t('dataEntry.sheet.summary.approved'),
          value: p?.approved ?? null,
          tone: 'success',
          hint: t('dataEntry.sheet.summary.approvedHint'),
          onClick:
            p && p.approved > 0
              ? () => {
                  onStatus('approved')
                }
              : undefined,
        },
        {
          id: 'sentBack',
          label: t('dataEntry.sheet.summary.sentBack'),
          value: p?.sentBack ?? null,
          tone: p && p.sentBack > 0 ? 'danger' : 'neutral',
          hint:
            p && p.sentBack > 0 ? t('dataEntry.sheet.summary.sentBackHint') : t('dataEntry.sheet.summary.sentBackNone'),
          onClick:
            p && p.sentBack > 0
              ? () => {
                  onStatus('rejected')
                }
              : undefined,
        },
      ]}
    />
  )
}
