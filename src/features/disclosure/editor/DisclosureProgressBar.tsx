import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { BookOpen, FileText, PencilLine } from 'lucide-react'
import { useAuth } from '../../../lib/session'
import { hasPermission } from '../../../lib/rbac'
import { useFmt } from '../../../lib/fmt'
import { spring } from '../../../ui/motion'
import { Button, Kbd, StatusPill, Tooltip } from '../../../ui'
import SaveStatus, { type SaveState } from '../../../components/shared/SaveStatus'
import { LiveblocksStatus } from './LiveblocksStatus'
import { PresenceAvatars } from './Presence'
import type { Breakdown, DisclosureWorkflowStatus } from './model'

export interface DisclosureProgressBarProps {
  frameworkName: string
  frameworkCode: string
  reportingYear: number
  workflowStatus: DisclosureWorkflowStatus
  completedCells: number
  totalCells: number
  breakdown: Breakdown
  readingMode: boolean
  onToggleReadingMode: () => void
  /** Editor-wide autosave state. */
  saveState?: SaveState
  savedAt?: number | null
}

const STATUS_PILL: Record<DisclosureWorkflowStatus, { status: string; label: string }> = {
  draft: { status: 'draft', label: 'disclosureEditor.progress.status.draft' },
  in_review: { status: 'submitted', label: 'disclosureEditor.progress.status.inReview' },
  published: { status: 'approved', label: 'disclosureEditor.progress.status.complete' },
}

/** The three workflow stages on one leaf ramp: approved (dark) → in review → drafted (lime). */
const SEGMENTS = [
  { key: 'approved', color: 'var(--chart-s1)', legend: 'disclosureEditor.progress.legendApproved' },
  { key: 'inReview', color: 'var(--chart-s2)', legend: 'disclosureEditor.progress.legendReview' },
  { key: 'drafted', color: 'var(--chart-s3)', legend: 'disclosureEditor.progress.legendDraft' },
] as const

/**
 * Top bar of the disclosure editor: framework, year and status; autosave;
 * presence; reading mode; the way to reports (built from approved values
 * only); and the progress rail — approved, in review and drafted segments
 * that grow on a spring as cells move forward.
 */
export default function DisclosureProgressBar({
  frameworkName,
  frameworkCode,
  reportingYear,
  workflowStatus,
  completedCells,
  totalCells,
  breakdown,
  readingMode,
  onToggleReadingMode,
  saveState = 'idle',
  savedAt = null,
}: DisclosureProgressBarProps) {
  const { permissions } = useAuth()
  const { t } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const pct = totalCells > 0 ? Math.round((completedCells / totalCells) * 100) : 0
  const pill = STATUS_PILL[workflowStatus]
  const width = (n: number) => (totalCells > 0 ? `${(n / totalCells) * 100}%` : '0%')

  return (
    <div className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-2 pt-3 sm:px-6">
        <div className="flex min-w-0 flex-1 basis-[260px] items-center gap-2">
          <span className="inline-flex h-6 flex-shrink-0 items-center whitespace-nowrap rounded-[var(--radius-xs)] bg-[var(--color-brand-soft)] px-2 text-caption font-semibold text-[var(--color-brand)]">
            {frameworkCode}
          </span>
          <h1 className="type-h3 min-w-0 truncate text-[var(--text-primary)]" title={frameworkName}>
            {frameworkName}
          </h1>
          <span className="flex-shrink-0 whitespace-nowrap text-caption tabular-nums text-[var(--text-tertiary)]">
            {t('disclosureEditor.progress.year', { year: reportingYear })}
          </span>
          <StatusPill status={pill.status} size="sm" className="flex-shrink-0">
            {t(pill.label)}
          </StatusPill>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <SaveStatus state={saveState} savedAt={savedAt} className="mr-1 hidden sm:inline-flex" />
          <LiveblocksStatus />
          <PresenceAvatars />
          <Tooltip
            content={readingMode ? t('disclosureEditor.progress.toEdit') : t('disclosureEditor.progress.toReading')}
          >
            <Button
              size="sm"
              variant={readingMode ? 'outline' : 'ghost'}
              aria-pressed={readingMode}
              onClick={onToggleReadingMode}
              icon={
                readingMode ? (
                  <PencilLine className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <BookOpen className="h-3.5 w-3.5" aria-hidden />
                )
              }
              className="whitespace-nowrap"
            >
              {readingMode ? t('disclosureEditor.progress.edit') : t('disclosureEditor.progress.reading')}
            </Button>
          </Tooltip>
          {hasPermission(permissions, 'reports.view') && (
            <Tooltip content={t('disclosureEditor.progress.toReportsHint')}>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => navigate('/reports')}
                icon={<FileText className="h-3.5 w-3.5" aria-hidden />}
                className="whitespace-nowrap"
              >
                <span className="hidden sm:inline">{t('disclosureEditor.progress.toReports')}</span>
                <span className="sm:hidden">{t('disclosureEditor.progress.toReportsShort')}</span>
              </Button>
            </Tooltip>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 px-4 pb-2.5 sm:px-6">
        <div
          className="flex h-1.5 flex-1 gap-[2px] overflow-hidden rounded-full bg-[var(--bg-tertiary)]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={totalCells}
          aria-valuenow={completedCells}
          aria-label={t('disclosureEditor.progress.railAria', { done: completedCells, total: totalCells })}
        >
          {SEGMENTS.map((s, i) => (
            <motion.span
              key={s.key}
              className="h-full rounded-full"
              style={{ background: s.color }}
              initial={{ width: 0 }}
              animate={{ width: width(breakdown[s.key]) }}
              transition={{ ...spring.gentle, delay: i * 0.06 }}
            />
          ))}
        </div>
        <span className="whitespace-nowrap text-caption tabular-nums text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">{f.number(completedCells)}</span>
          {' / '}
          {f.number(totalCells)}
          <span className="hidden sm:inline"> {t('disclosureEditor.progress.cellsComplete')}</span>
          <span className="ml-2 font-semibold text-[var(--text-primary)]">
            {t('disclosureEditor.progress.pct', { pct })}
          </span>
        </span>
      </div>

      <div className="-mt-1 hidden items-center gap-4 px-4 pb-2 text-caption text-[var(--text-tertiary)] sm:px-6 md:flex">
        {SEGMENTS.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />
            {t(s.legend, { count: breakdown[s.key] })}
          </span>
        ))}
        {!readingMode && (
          <span className="ml-auto hidden items-center gap-3 lg:inline-flex" aria-hidden>
            <span className="inline-flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> {t('disclosureEditor.document.kbMove')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Enter</Kbd> {t('disclosureEditor.document.kbEdit')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Esc</Kbd> {t('disclosureEditor.document.kbCancel')}
            </span>
          </span>
        )}
      </div>
    </div>
  )
}
