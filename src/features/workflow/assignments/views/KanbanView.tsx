import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarClock, FileText } from 'lucide-react'
import type { QuestionAssignment } from '../../../../lib/api/assignments'
import type { OrgEntity } from '../../../../lib/api/org'
import { itemLabel } from '../../../../lib/itemLabel'
import { useFmt } from '../../../../lib/fmt'
import { Avatar, toneForStatus } from '../../../../ui'
import { STATUSES, isOverdue, type AssignmentStatus } from '../model'

const DOT: Record<string, string> = {
  neutral: 'var(--text-quaternary)',
  info: 'var(--status-info)',
  success: 'var(--status-success)',
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)',
  brand: 'var(--color-brand)',
}

/** One lane per workflow status; a card opens the assignment. */
export default function KanbanView({
  assignments,
  entityById,
  onOpen,
}: {
  assignments: QuestionAssignment[]
  entityById: Map<string, OrgEntity>
  onOpen: (a: QuestionAssignment) => void
}) {
  const { t } = useTranslation()
  const lanes = useMemo(() => {
    const m = new Map<AssignmentStatus, QuestionAssignment[]>(STATUSES.map((s) => [s, []]))
    for (const a of assignments) m.get(a.status)?.push(a)
    return m
  }, [assignments])

  return (
    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
      {STATUSES.map((status) => {
        const cards = lanes.get(status) ?? []
        return (
          <section
            key={status}
            aria-label={t(`workflowStatus.status.${status}`)}
            className="flex max-h-[calc(100vh-280px)] w-[288px] flex-shrink-0 flex-col rounded-[var(--radius-xl)] bg-[var(--bg-secondary)]"
          >
            <header className="flex items-center gap-2 px-3 pb-2 pt-3">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: DOT[toneForStatus(status)] ?? DOT.neutral }}
                aria-hidden
              />
              <h3 className="text-small font-medium text-[var(--text-primary)]">
                {t(`workflowStatus.status.${status}`)}
              </h3>
              <span className="ml-auto text-caption tabular-nums text-[var(--text-tertiary)]">{cards.length}</span>
            </header>
            <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {cards.length === 0 ? (
                <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] py-6 text-center text-caption text-[var(--text-tertiary)]">
                  {t('assignments.kanban.emptyLane')}
                </p>
              ) : (
                cards.map((a) => <KanbanCard key={a.id} a={a} entity={entityById.get(a.entityId)} onOpen={onOpen} />)
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function KanbanCard({
  a,
  entity,
  onOpen,
}: {
  a: QuestionAssignment
  entity: OrgEntity | undefined
  onOpen: (a: QuestionAssignment) => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const overdue = isOverdue(a)
  return (
    <button
      type="button"
      onClick={() => onOpen(a)}
      className="block w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-left shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-micro hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
    >
      <div className="font-mono text-caption text-[var(--text-tertiary)]">{a.gri_code}</div>
      <div className="mt-0.5 line-clamp-2 text-small font-medium text-[var(--text-primary)]">
        {itemLabel(a, i18n.language)}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-[var(--text-tertiary)]">
        {entity && <span className="truncate">{entity.name}</span>}
        {a.response_type === 'narrative' && (
          <span className="inline-flex items-center gap-1">
            <FileText className="h-3 w-3" aria-hidden />
            {t('assignments.drawer.narrative')}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar name={a.assigneeName} size="xs" />
          <span className="truncate text-caption text-[var(--text-secondary)]">{a.assigneeName}</span>
        </span>
        {a.due_date && (
          <span
            className={`inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-caption tabular-nums ${overdue ? 'font-medium text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
          >
            <CalendarClock className="h-3 w-3" aria-hidden />
            {f.date(a.due_date, { style: 'short' })}
          </span>
        )}
      </div>
    </button>
  )
}
