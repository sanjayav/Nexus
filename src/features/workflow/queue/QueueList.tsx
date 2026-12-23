import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertOctagon, AlertTriangle, EyeOff } from 'lucide-react'
import type { Anomaly } from '../../../lib/api/anomalies'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { listItemMotion, spring } from '../../../ui/motion'
import { ageTone } from '../../../lib/waitingAge'
import WaitingAge from '../../../components/shared/WaitingAge'
import { enteredStageAt, hoursSince, type QueueKind } from './kinds'

interface ListProps {
  kind: QueueKind
  queue: QuestionAssignment[]
  selectedId: string | null
  flags: Map<string, Anomaly[]>
  entityName: (id: string) => string
  heldBack: number
  onSelect: (id: string) => void
}

/** Desktop: the queue as hairline rows (oldest first) beside the detail panel. Mobile: a horizontal strip above the detail. */
export default function QueueList(props: ListProps) {
  return (
    <>
      <DesktopList {...props} />
      <MobileStrip {...props} />
    </>
  )
}

function DesktopList({ kind, queue, selectedId, flags, entityName, heldBack, onSelect }: ListProps) {
  const { t } = useTranslation()
  const listRef = useRef<HTMLUListElement>(null)
  // Keyboard triage moves the selection; keep the selected row in view without animating the scroll.
  useEffect(() => {
    if (!selectedId) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  return (
    <nav
      aria-label={t('workflowQueue.listAria')}
      className="hidden min-w-0 lg:sticky lg:top-0 lg:block lg:max-h-[calc(100dvh-128px)] lg:overflow-y-auto"
    >
      <div className="flex h-9 items-center justify-between gap-3 border-b border-[var(--border-default)]">
        <span className="text-caption text-[var(--text-tertiary)]">{t('workflowQueue.queueHeading')}</span>
        <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('workflowQueue.queueCount', { count: queue.length })}
        </span>
      </div>
      <ul ref={listRef} className="border-b border-[var(--border-default)]">
        <AnimatePresence initial={false}>
          {queue.map((a) => (
            <motion.li
              key={a.id}
              layout
              {...listItemMotion}
              data-row={a.id}
              className="border-b border-[var(--border-subtle)] last:border-b-0"
            >
              <QueueRow
                a={a}
                kind={kind}
                selected={a.id === selectedId}
                flags={flags.get(a.id) ?? []}
                entity={entityName(a.entityId)}
                onSelect={() => onSelect(a.id)}
              />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {heldBack > 0 && (
        <p
          className="flex items-start gap-2 py-3 text-caption text-[var(--text-tertiary)]"
          data-testid="queue-held-back"
        >
          <EyeOff className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" aria-hidden />
          {t(`workflowQueue.fourEyes.heldBack_${kind}`, { count: heldBack })}
        </p>
      )}
    </nav>
  )
}

function QueueRow({
  a,
  kind,
  selected,
  flags,
  entity,
  onSelect,
}: {
  a: QuestionAssignment
  kind: QueueKind
  selected: boolean
  flags: Anomaly[]
  entity: string
  onSelect: () => void
}) {
  const { i18n, t } = useTranslation()
  const f = useFmt()
  const critical = flags.some((x) => x.severity === 'critical')
  const hours = hoursSince(enteredStageAt(a, kind))
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={`relative grid min-h-[44px] w-full grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-x-4 py-2 pl-3 pr-2 text-left transition-colors duration-micro ease-out xl:grid-cols-[84px_minmax(0,1fr)_minmax(0,140px)_auto] ${
        selected ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
      }`}
    >
      {selected && (
        <motion.span
          layoutId="queue-selected"
          className="absolute inset-y-0 left-0 w-[2px] bg-[var(--text-primary)]"
          transition={spring.snappy}
          aria-hidden
        />
      )}
      <span className="truncate font-mono text-caption text-[var(--text-secondary)]">{a.gri_code}</span>
      <span className="min-w-0">
        <span className="block truncate text-small text-[var(--text-primary)]">{itemLabel(a, i18n.language)}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-2 text-caption">
          <span className="truncate text-[var(--text-tertiary)] xl:hidden">{entity}</span>
          <WaitingAge hours={hours} />
          {flags.length > 0 && (
            <span
              className="inline-flex min-w-0 items-center gap-1"
              style={{ color: critical ? 'var(--status-danger)' : 'var(--status-warning)' }}
            >
              {critical ? (
                <AlertOctagon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
              )}
              <span className="truncate">{t('workflowQueue.flagged', { count: flags.length })}</span>
            </span>
          )}
        </span>
      </span>
      <span className="hidden truncate text-caption text-[var(--text-tertiary)] xl:block">{entity}</span>
      <span className="whitespace-nowrap text-right text-small tabular-nums text-[var(--text-primary)]">
        {a.response_type === 'narrative'
          ? t('workflowQueue.narrativeShort')
          : a.value != null
            ? f.number(a.value)
            : '—'}
      </span>
    </button>
  )
}

function MobileStrip({ queue, selectedId, flags, entityName, onSelect, kind }: ListProps) {
  const { t } = useTranslation()
  return (
    <div
      className="lg:hidden -mx-4 px-4 sm:-mx-6 sm:px-6 overflow-x-auto snap-x"
      aria-label={t('workflowQueue.listAria')}
      role="navigation"
    >
      <div className="flex gap-2 w-max pb-1">
        {queue.map((a) => {
          const on = a.id === selectedId
          const fl = flags.get(a.id) ?? []
          const tone = ageTone(hoursSince(enteredStageAt(a, kind)))
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelect(a.id)}
              aria-current={on ? 'true' : undefined}
              className={`snap-start h-control px-3 inline-flex items-center gap-2 rounded-control border text-small whitespace-nowrap transition-colors duration-micro ${
                on
                  ? 'border-[var(--text-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-secondary)]'
              }`}
            >
              {(fl.length > 0 || tone !== 'neutral') && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    background:
                      fl.some((x) => x.severity === 'critical') || tone === 'danger'
                        ? 'var(--status-danger)'
                        : 'var(--status-warning)',
                  }}
                  aria-hidden
                />
              )}
              <span className="font-mono font-medium">{a.gri_code}</span>
              <span className="text-[var(--text-tertiary)]">{entityName(a.entityId)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
