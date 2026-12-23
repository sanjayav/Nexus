import { useRef, useState, type KeyboardEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Eye, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Anomaly, AnomalyStatusValue } from '../../../lib/api/anomalies'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import {
  Button,
  Check,
  DeltaChip,
  EmptyState,
  Kbd,
  RowActions,
  SegmentedControl,
  StatusPill,
  TableFrame,
  TableToolbar,
} from '../../../ui'
import { listItemMotion } from '../../../ui/motion'
import {
  SEVERITY_FILTERS,
  STATUS_FILTERS,
  STATUS_TONE,
  keyOf,
  sevKey,
  statusOf,
  type SeverityFilter,
  type StatusFilter,
  type StatusMap,
} from './model'
import { SeverityPill } from './parts'

const PAGE = 50

interface Props {
  rows: Anomaly[]
  statuses: StatusMap
  busy: ReadonlySet<string>
  severity: SeverityFilter
  status: StatusFilter
  onSeverity: (v: SeverityFilter) => void
  onStatus: (v: StatusFilter) => void
  onClearFilters: () => void
  /** Applies a status to one or many anomalies; resolves when every request has settled. */
  onSetStatus: (items: Anomaly[], status: AnomalyStatusValue) => Promise<unknown>
  /** Opens the reason dialog for one or many anomalies. */
  onDismiss: (items: Anomaly[]) => void
}

/**
 * The investigation queue, severity first. Rows can be selected for bulk
 * investigate / resolve / dismiss. Keyboard: ↑ ↓ (or J K) move between rows,
 * X or Space selects the focused row.
 */
export default function TriageList({
  rows,
  statuses,
  busy,
  severity,
  status,
  onSeverity,
  onStatus,
  onClearFilters,
  onSetStatus,
  onDismiss,
}: Props) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const listRef = useRef<HTMLUListElement>(null)
  const shown = rows.slice(0, PAGE)
  const picked = shown.filter((a) => selected.has(keyOf(a)))
  const allPicked = shown.length > 0 && picked.length === shown.length
  const filtersActive = severity !== 'all' || status !== 'all'

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const clear = () => setSelected(new Set())
  const bulk = (s: AnomalyStatusValue) => {
    void onSetStatus(picked, s).then(clear)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = [...(listRef.current?.querySelectorAll<HTMLLIElement>('li[data-row]') ?? [])]
    const row = (e.target as HTMLElement).closest<HTMLLIElement>('li[data-row]')
    const i = row ? items.indexOf(row) : -1
    const move = (to: number) => {
      e.preventDefault()
      items[Math.max(0, Math.min(items.length - 1, to))]?.focus()
    }
    if (e.key === 'ArrowDown' || e.key === 'j') move(i + 1)
    else if (e.key === 'ArrowUp' || e.key === 'k') move(i - 1)
    else if ((e.key === 'x' || e.key === ' ') && row && e.target === row) {
      e.preventDefault()
      toggle(row.dataset.row ?? '')
    }
  }

  const toolbar = (
    <TableToolbar
      filters={
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-2"
          role="toolbar"
          aria-label={t('anomalyPage.filters.aria')}
        >
          <SegmentedControl
            size="sm"
            aria-label={t('anomalyPage.filters.severity')}
            value={severity}
            onChange={onSeverity}
            options={SEVERITY_FILTERS.map((v) => ({
              value: v,
              label: v === 'all' ? t('common.all') : t(`anomalyPage.severity.${v}`),
            }))}
          />
          <SegmentedControl
            size="sm"
            aria-label={t('anomalyPage.filters.status')}
            value={status}
            onChange={onStatus}
            options={STATUS_FILTERS.map((v) => ({
              value: v,
              label: v === 'all' ? t('common.all') : t(`anomaly.status.${v}`),
            }))}
          />
        </div>
      }
      actions={
        picked.length > 0 ? (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label={t('anomalyPage.triage.bulkAria')}
          >
            <span
              className="mr-1 text-caption font-medium tabular-nums text-[var(--text-secondary)]"
              aria-live="polite"
            >
              {t('anomalyPage.triage.selected', { count: picked.length })}
            </span>
            <Button
              variant="ghost"
              size="xs"
              icon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => bulk('investigating')}
            >
              {t('anomaly.investigate')}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={() => bulk('resolved')}
            >
              {t('anomalyPage.triage.resolve')}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              icon={<XCircle className="h-3.5 w-3.5" />}
              onClick={() => onDismiss(picked)}
            >
              {t('anomaly.dismiss')}
            </Button>
            <Button variant="ghost" size="xs" onClick={clear}>
              {t('anomalyPage.triage.clearSelection')}
            </Button>
          </div>
        ) : undefined
      }
    />
  )

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-[var(--text-tertiary)]">
      <span>
        {rows.length > PAGE
          ? t('anomalyPage.triage.showingFirst', { shown: PAGE, total: rows.length })
          : t('anomalyPage.triage.count', { count: rows.length })}
      </span>
      <span className="hidden items-center gap-1 sm:inline-flex">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd> {t('anomalyPage.triage.keysMove')} · <Kbd>X</Kbd> {t('anomalyPage.triage.keysSelect')}
      </span>
    </div>
  )

  return (
    <TableFrame toolbar={toolbar} footer={shown.length > 0 ? footer : undefined}>
      {shown.length === 0 ? (
        filtersActive ? (
          <EmptyState
            variant="filtered"
            density="compact"
            title={t('anomalyPage.triage.empty')}
            onClearFilters={onClearFilters}
          />
        ) : (
          <EmptyState
            variant="cleared"
            density="compact"
            title={t('anomalyPage.triage.clearedTitle')}
            body={t('anomalyPage.triage.clearedBody')}
          />
        )
      ) : (
        <>
          <label className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-5 py-2 text-caption text-[var(--text-tertiary)]">
            <Check
              variant="bare"
              label={t('anomalyPage.triage.selectAll')}
              checked={allPicked}
              indeterminate={picked.length > 0}
              onChange={() => setSelected(allPicked ? new Set() : new Set(shown.map(keyOf)))}
            />
            <span aria-hidden>{t('anomalyPage.triage.selectAll')}</span>
          </label>
          <ul
            ref={listRef}
            className="divide-y divide-[var(--border-subtle)]"
            aria-label={t('anomalyPage.triage.title')}
            onKeyDown={onKeyDown}
          >
            <AnimatePresence initial={false}>
              {shown.map((a, i) => (
                <TriageRow
                  key={keyOf(a)}
                  a={a}
                  first={i === 0}
                  status={statusOf(statuses, a)}
                  busy={busy.has(keyOf(a))}
                  selected={selected.has(keyOf(a))}
                  onToggle={() => toggle(keyOf(a))}
                  onSetStatus={(s) => void onSetStatus([a], s)}
                  onDismiss={() => onDismiss([a])}
                />
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
    </TableFrame>
  )
}

function TriageRow({
  a,
  first,
  status,
  busy,
  selected,
  onToggle,
  onSetStatus,
  onDismiss,
}: {
  a: Anomaly
  first: boolean
  status: AnomalyStatusValue
  busy: boolean
  selected: boolean
  onToggle: () => void
  onSetStatus: (s: AnomalyStatusValue) => void
  onDismiss: () => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const sev = sevKey(a.severity)
  const delta = f.toNumber(a.delta_pct)
  const closed = status === 'resolved' || status === 'dismissed'
  const key = keyOf(a)
  // One visible action: the next step for this row. The other two sit in the overflow menu.
  const actions = [
    {
      id: 'investigating',
      label: t('anomaly.investigate'),
      title: t('anomalyPage.triage.investigateTitle'),
      icon: <Eye className="h-3.5 w-3.5" aria-hidden />,
      onSelect: () => onSetStatus('investigating'),
      current: status === 'investigating',
    },
    {
      id: 'resolved',
      label: t('anomalyPage.triage.resolve'),
      title: t('anomalyPage.triage.resolveTitle'),
      icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />,
      onSelect: () => onSetStatus('resolved'),
      current: status === 'resolved',
    },
    {
      id: 'dismissed',
      label: t('anomaly.dismiss'),
      title: t('anomalyPage.triage.dismissTitle'),
      icon: <XCircle className="h-3.5 w-3.5" aria-hidden />,
      onSelect: onDismiss,
      current: status === 'dismissed',
    },
  ]
  const primary = status === 'open' ? actions[0] : status === 'investigating' ? actions[1] : null
  return (
    <motion.li
      layout="position"
      {...listItemMotion}
      data-row={key}
      data-selected={selected || undefined}
      tabIndex={first ? 0 : -1}
      aria-label={a.headline}
      className="relative outline-none focus-visible:bg-[var(--bg-hover)] data-[selected]:bg-[var(--color-accent-tint)]"
    >
      <div
        className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-6 ${closed ? 'opacity-70' : ''}`}
      >
        <Check
          variant="bare"
          className="mt-0.5"
          checked={selected}
          onChange={onToggle}
          label={t('anomalyPage.triage.selectRow', { title: a.headline })}
          tabIndex={-1}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityPill severity={sev} size="sm" />
            <span className="text-caption text-[var(--text-tertiary)]">
              {t(`anomalyPage.types.${a.anomaly_type}`, { defaultValue: a.anomaly_type })}
            </span>
            <StatusPill
              tone={STATUS_TONE[status]}
              size="sm"
              dot={status === 'investigating'}
              layoutId={`an-status-${key}`}
            >
              {t(`anomaly.status.${status}`)}
            </StatusPill>
          </div>
          <p className="mt-1 text-small font-medium text-[var(--text-primary)]">{a.headline}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-caption text-[var(--text-tertiary)]">
            <span className="font-medium tabular-nums text-[var(--text-secondary)]">{a.gri_code}</span>
            <span className="max-w-[36ch] truncate">{itemLabel(a, i18n.language)}</span>
            <span aria-hidden>·</span>
            <span>{a.entity_name}</span>
          </p>
          {a.triage_note && status !== 'open' && (
            <p className="mt-1 line-clamp-2 text-caption text-[var(--text-secondary)]">
              {t('anomalyPage.triage.note', { note: a.triage_note })}
            </p>
          )}
        </div>
        <div className="col-start-2 mt-3 flex items-center justify-between gap-3 md:col-start-3 md:mt-0 md:flex-col md:items-end">
          <div className="text-right tabular-nums">
            <div className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
              {f.number(a.prior, { maxFraction: 1 })} <ArrowRight className="-mt-0.5 inline h-3 w-3" aria-hidden />{' '}
              <span className="text-small font-semibold text-[var(--text-primary)]">
                {f.number(a.current, { maxFraction: 1 })}
              </span>
            </div>
            {delta != null && (
              <div className="flex items-center justify-end gap-1 text-caption">
                <DeltaChip delta={{ value: delta, percent: true }} />
                {a.prior_year ? (
                  <span className="font-normal text-[var(--text-tertiary)]">
                    {' '}
                    {t('anomalyPage.triage.vsYear', { year: a.prior_year })}
                  </span>
                ) : null}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1">
            {primary && (
              <Button
                variant="secondary"
                size="xs"
                title={primary.title}
                onClick={primary.onSelect}
                disabled={busy}
                icon={primary.icon}
              >
                {primary.label}
              </Button>
            )}
            <RowActions
              menuLabel={t('anomalyPage.triage.more', { title: a.headline })}
              items={actions
                .filter((x) => x !== primary)
                .map((x) => ({
                  id: x.id,
                  label: x.label,
                  icon: x.icon,
                  onSelect: x.onSelect,
                  disabled: busy || x.current,
                }))}
            />
          </div>
        </div>
      </div>
    </motion.li>
  )
}
