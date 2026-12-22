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

/** Desktop: the queue as a sticky list (oldest first). Mobile: a horizontal strip above the detail. */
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
      className="hidden lg:flex flex-col surface-paper overflow-hidden lg:sticky lg:top-4 max-h-[calc(100vh-160px)]"
    >
      <div className="px-4 h-11 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
        <span className="text-small font-medium text-[var(--text-primary)]">{t('workflowQueue.queueHeading')}</span>
        <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('workflowQueue.queueCount', { count: queue.length })}
        </span>
      </div>
      <ul ref={listRef} className="overflow-y-auto flex-1">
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
          className="flex items-start gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-caption text-[var(--text-tertiary)]"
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
      className={`relative w-full text-left px-4 py-3 transition-colors duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)] ${
        selected ? 'bg-[var(--color-brand-soft)]' : 'hover:bg-[var(--bg-hover)]'
      }`}
    >
      {selected && (
        <motion.span
          layoutId="queue-selected"
          className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-[var(--color-signal)]"
          transition={spring.snappy}
          aria-hidden
        />
      )}
      <span className="flex items-center gap-2 text-caption">
        <span className="font-mono font-medium text-[var(--text-primary)]">{a.gri_code}</span>
        <span className="text-[var(--text-tertiary)] truncate">{entity}</span>
        <span className="ml-auto tabular-nums font-medium text-[var(--text-primary)] whitespace-nowrap">
          {a.response_type === 'narrative'
            ? t('workflowQueue.narrativeShort')
            : a.value != null
              ? f.number(a.value)
              : '—'}
        </span>
      </span>
      <span className="mt-1 block text-small text-[var(--text-secondary)] line-clamp-2">
        {itemLabel(a, i18n.language)}
      </span>
      <span className="mt-1.5 flex items-center gap-2 text-caption min-w-0">
        <WaitingAge hours={hours} />
        {flags.length > 0 && (
          <span
            className="inline-flex items-center gap-1 min-w-0"
            style={{ color: critical ? 'var(--status-danger)' : 'var(--status-warning)' }}
          >
            {critical ? (
              <AlertOctagon className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
            )}
            <span className="truncate">{t('workflowQueue.flagged', { count: flags.length })}</span>
          </span>
        )}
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
              className={`snap-start h-11 px-3 inline-flex items-center gap-2 rounded-[var(--radius-md)] border text-small whitespace-nowrap transition-colors duration-micro ${
                on
                  ? 'border-[var(--color-brand-line)] bg-[var(--color-brand-soft)] text-[var(--text-primary)]'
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
