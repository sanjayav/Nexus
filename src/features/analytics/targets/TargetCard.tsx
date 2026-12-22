import { motion } from 'framer-motion'
import { Pencil, ShieldCheck, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, StatusPill, Tooltip } from '../../../ui'
import { stagger, transition } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import type { OrgTarget } from '../api'
import type { TargetGap } from '../components/targetGap'
import { KIND_ACCENT, STATUS_TONE, kindOf, progressOf, scopeLabel, statusLabel, statusOf } from './model'

interface Props {
  target: OrgTarget
  gap: TargetGap | null
  selected: boolean
  canEdit: boolean
  onEdit: () => void
  onRemove: () => void
}

/**
 * One target: baseline → commitment → target value, and a progress track of
 * the committed cut achieved, with a marker where the pathway expects it.
 */
export default function TargetCard({ target, gap, selected, canEdit, onEdit, onRemove }: Props) {
  const { t } = useTranslation()
  const f = useFmt()
  const status = statusOf(target.status)
  const { targetValue, achievedPct, expectedPct } = progressOf(target, gap)
  const behind = gap?.onTrack === false

  return (
    <motion.article
      {...stagger.item}
      data-selected={selected || undefined}
      className="surface-paper flex flex-col gap-4 p-5 data-[selected]:border-[var(--color-brand-line)]"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="type-h3 min-w-0 break-words text-[var(--text-primary)]">{target.label}</h3>
            <StatusPill tone={STATUS_TONE[status]} size="sm">
              {statusLabel(t, status)}
            </StatusPill>
          </div>
          <p className="mt-1 text-caption text-[var(--text-tertiary)]">{scopeLabel(t, target.scope_coverage)}</p>
        </div>
        {canEdit && (
          <div className="-mr-1.5 -mt-1 flex flex-shrink-0 items-center gap-0.5">
            <Tooltip content={t('climateTargets.card.edit')}>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('climateTargets.card.edit')}
                onClick={onEdit}
                className="w-8 px-0"
                icon={<Pencil className="h-4 w-4" />}
              />
            </Tooltip>
            <Tooltip content={t('climateTargets.card.remove')}>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('climateTargets.card.remove')}
                onClick={onRemove}
                className="w-8 px-0"
                icon={<Trash2 className="h-4 w-4" />}
              />
            </Tooltip>
          </div>
        )}
      </header>

      <dl className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] rounded-[var(--radius-lg)] bg-[var(--bg-secondary)]">
        <Figure
          label={t('climateTargets.card.baseline')}
          value={f.number(target.baseline_value, { maxFraction: 1 })}
          sub={`${f.unit(target.baseline_unit)} · ${target.baseline_year}`}
        />
        <Figure
          label={t('climateTargets.card.reduction')}
          value={`−${f.number(target.target_reduction_pct)}%`}
          sub={t('climateTargets.card.by', { year: target.target_year })}
        />
        <Figure
          label={t('climateTargets.card.target')}
          value={f.number(targetValue, { maxFraction: 1 })}
          sub={`${f.unit(target.baseline_unit)} · ${target.target_year}`}
        />
      </dl>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-caption text-[var(--text-tertiary)]">
          <span>{t('climateTargets.card.progress')}</span>
          <span className="text-right font-medium tabular-nums text-[var(--text-secondary)]">
            {achievedPct == null
              ? t('climateTargets.card.noActuals')
              : t('climateTargets.card.progressValue', {
                  pct: f.number(achievedPct, { maxFraction: 0 }),
                  year: gap?.latestYear,
                })}
          </span>
        </div>
        <div
          className="relative h-2 rounded-full bg-[var(--bg-tertiary)]"
          role="meter"
          aria-label={t('climateTargets.card.progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={achievedPct == null ? undefined : Math.round(achievedPct)}
        >
          {achievedPct != null && (
            <motion.div
              className="absolute inset-y-0 left-0 w-full origin-left rounded-full"
              style={{ background: behind ? 'var(--status-danger)' : KIND_ACCENT[kindOf(target.kind)] }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: achievedPct / 100 }}
              transition={transition.slow}
            />
          )}
          {expectedPct != null && (
            <span
              className="absolute -bottom-1 -top-1 w-0.5 rounded-full bg-[var(--text-primary)]"
              style={{ left: `calc(${expectedPct}% - 1px)` }}
              aria-hidden
            />
          )}
        </div>
        {expectedPct != null && (
          <p className="mt-1.5 text-caption text-[var(--text-tertiary)]">
            {t('climateTargets.card.expectedHint', { pct: f.number(expectedPct, { maxFraction: 0 }) })}
          </p>
        )}
      </div>

      {(target.notes || target.validated_by) && (
        <footer className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
          {target.notes && <p className="text-caption text-[var(--text-secondary)]">{target.notes}</p>}
          {target.validated_by && (
            <p className="inline-flex items-center gap-1.5 text-caption text-[var(--status-success)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />{' '}
              {t('climateTargets.card.validatedBy', { name: target.validated_by })}
            </p>
          )}
        </footer>
      )}
    </motion.article>
  )
}

function Figure({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 px-3 py-3 text-center">
      <dt className="text-caption text-[var(--text-tertiary)]">{label}</dt>
      <dd className="type-h2 type-figure mt-1 tabular-nums text-[var(--text-primary)]">{value}</dd>
      <dd className="mt-0.5 break-words text-caption text-[var(--text-tertiary)]">{sub}</dd>
    </div>
  )
}
