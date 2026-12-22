import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Hash } from 'lucide-react'
import { EmptyState, SealCheck, SideSheet, Skeleton, StatusPill } from '../../../ui'
import { dur, ease, staggerDelay } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import { itemLabel } from '../../../lib/itemLabel'
import { itemSectionLabel, itemSubsectionLabel } from '../../../components/value-entry/labels'
import type { OrgEntity } from '../../../lib/api/org'
import { useLineage, type Lineage } from '../queries'
import type { FigureRow } from '../model'

/**
 * Lineage of one approved figure: each entity's approval with its content
 * hash recomputed in the browser, and the assignment's events from entry to
 * approval.
 */
export default function LineageSheet({
  row,
  entities,
  year,
  onClose,
}: {
  row: FigureRow | null
  entities: OrgEntity[]
  year: number | null
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const lineage = useLineage(row?.approvals ?? null)
  const allVerified = lineage.data && lineage.data.length > 0 ? lineage.data.every((l) => l.verified) : null

  return (
    <SideSheet
      open={row !== null}
      onClose={onClose}
      width={520}
      title={row ? itemLabel(row.item, i18n.language) : ''}
      description={
        row
          ? `${row.item.gri_code} · ${itemSectionLabel(t, row.item)} · ${itemSubsectionLabel(t, row.item)}`
          : undefined
      }
    >
      {row && (
        <div className="space-y-6">
          <div className="rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-caption text-[var(--text-tertiary)]">
                {year ? t('auditor.view.periodYear', { year }) : t('auditor.view.lineage')}
              </span>
              <StatusPill status="approved" size="sm" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="type-h1 type-figure text-[var(--text-primary)]">
                {row.total !== null ? f.exact(row.total) : (row.text ?? t('auditor.figures.narrative'))}
              </span>
              {row.total !== null && row.item.unit && (
                <span className="text-small text-[var(--text-tertiary)]">{f.unit(row.item.unit)}</span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <h3 className="type-h3 text-[var(--text-primary)]">{t('auditor.view.lineage')}</h3>
            {allVerified === true && (
              <span className="inline-flex items-center gap-1.5 text-caption font-medium text-[var(--status-success)]">
                <SealCheck size={16} />
                {t('auditor.view.hashVerified')}
              </span>
            )}
            {allVerified === false && (
              <StatusPill tone="danger" size="sm">
                {t('auditor.view.hashMismatch')}
              </StatusPill>
            )}
          </div>

          {lineage.isPending && (
            <div className="space-y-3" role="status" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={52} rounded="lg" className="block" />
              ))}
            </div>
          )}
          {lineage.isError && (
            <EmptyState
              variant="error"
              density="compact"
              title={t('auditor.view.trailFailed')}
              onRetry={() => void lineage.refetch()}
            />
          )}
          {lineage.data?.map((l) => (
            <EntityTrail key={l.approval.approvalId} lineage={l} entities={entities} />
          ))}
        </div>
      )}
    </SideSheet>
  )
}

function EntityTrail({ lineage: l, entities }: { lineage: Lineage; entities: OrgEntity[] }) {
  const { t } = useTranslation()
  const f = useFmt()
  const entity = entities.find((e) => e.id === l.approval.entityId)?.name ?? l.approval.entityId
  return (
    <section className="space-y-2 border-t border-[var(--border-subtle)] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-small font-medium text-[var(--text-primary)]">{entity}</span>
        <span className="text-small tabular-nums text-[var(--text-primary)]">
          {l.approval.value !== null ? f.exact(l.approval.value) : (l.approval.valueText ?? '—')}
        </span>
      </div>
      <div className="text-caption text-[var(--text-tertiary)]">
        {t('auditor.view.approvedBy', {
          name: l.approval.approvedByName ?? t('auditor.view.system'),
          at: f.dateTime(l.approval.approvedAt),
        })}
      </div>
      <div
        className="flex min-w-0 items-center gap-1.5 font-mono text-caption text-[var(--text-tertiary)]"
        title={l.approval.contentHash}
      >
        <Hash className="h-3 w-3 flex-shrink-0" aria-hidden />
        <span className="truncate">{l.approval.contentHash.replace(/^sha256:/, '')}</span>
        {!l.verified && (
          <StatusPill tone="danger" size="sm">
            {t('auditor.view.hashMismatch')}
          </StatusPill>
        )}
      </div>
      <ol className="pt-2">
        {l.history.events.length === 0 && (
          <li className="text-small text-[var(--text-tertiary)]">{t('auditor.view.noEvents')}</li>
        )}
        {l.history.events.map((ev, idx) => (
          <motion.li
            key={ev.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out, delay: staggerDelay(idx) }}
            className="relative pb-4 pl-6 last:pb-0"
          >
            {idx < l.history.events.length - 1 && (
              <span className="absolute bottom-0 left-[5px] top-4 w-px bg-[var(--border-default)]" aria-hidden />
            )}
            <span
              className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-[var(--bg-elevated)]"
              style={{ background: eventColor(ev.to) }}
              aria-hidden
            />
            <span className="text-small font-medium text-[var(--text-primary)]">
              {ev.to && ev.from !== ev.to
                ? t(`workflowStatus.status.${ev.to}`, { defaultValue: ev.to })
                : t(`auditor.event.${ev.kind ?? 'edit'}`, { defaultValue: ev.kind ?? ev.action })}
            </span>
            <div className="mt-0.5 text-caption text-[var(--text-secondary)]">
              {ev.actor_name ?? ev.actor_email ?? t('auditor.view.system')}
            </div>
            <div className="text-caption text-[var(--text-tertiary)]">{f.dateTime(ev.at)}</div>
            {ev.comment && (
              <p className="mt-1.5 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] p-2.5 text-small text-[var(--text-secondary)]">
                {ev.comment}
              </p>
            )}
          </motion.li>
        ))}
      </ol>
    </section>
  )
}

function eventColor(to: string | null): string {
  if (to === 'approved') return 'var(--status-success)'
  if (to === 'rejected') return 'var(--status-danger)'
  if (to === 'submitted' || to === 'reviewed') return 'var(--status-info)'
  return 'var(--text-quaternary)'
}
