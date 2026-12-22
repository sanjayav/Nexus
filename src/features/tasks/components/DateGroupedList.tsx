import { useMemo, useState } from 'react'
import { LayoutGroup, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { OrgEntity, OrgMember } from '../../../lib/api/org'
import { spring } from '../../../ui/motion'
import TaskRow from './TaskRow'
import { groupKeyFor, GROUP_LABELS, GROUP_ORDER, DEFAULT_COLLAPSED, type DateGroupKey } from './shared'

interface DateGroupedListProps {
  assignments: QuestionAssignment[]
  questionById: Map<string, NexusQuestionnaireItem>
  entityById: Map<string, OrgEntity>
  entities: OrgEntity[]
  members: OrgMember[]
  expandedId: string | null
  focusedId: string | null
  onToggle: (id: string) => void
  onUpdate: (id: string, patch: Partial<QuestionAssignment>) => Promise<void> | void
  /** Optional row-ref registry — exposes per-id DOM nodes for keyboard nav. */
  registerRow?: (id: string, node: HTMLDivElement | null) => void
  /** Controlled collapsed groups (else internal, with "Approved" collapsed). */
  collapsed?: Set<DateGroupKey>
  onToggleGroup?: (k: DateGroupKey) => void
}

const TONE: Partial<Record<DateGroupKey, string>> = {
  returned: 'var(--status-danger)',
  overdue: 'var(--status-danger)',
  today: 'var(--status-warning)',
  week: 'var(--status-warning)',
  submitted: 'var(--status-info)',
  done: 'var(--status-success)',
}

/**
 * List view. Work sent back comes first, then open work grouped by deadline
 * (Overdue → Later); work that has left the user's hands sits in
 * "Submitted" and "Approved" (collapsed) at the bottom. Each group is one
 * hairline-divided panel; rows share a LayoutGroup so a submitted row glides
 * to its new group.
 */
export default function DateGroupedList({
  assignments,
  questionById,
  entityById,
  entities,
  members,
  expandedId,
  focusedId,
  onToggle,
  onUpdate,
  registerRow,
  collapsed,
  onToggleGroup,
}: DateGroupedListProps) {
  const { t } = useTranslation()
  const [localCollapsed, setLocalCollapsed] = useState<Set<DateGroupKey>>(() => new Set(DEFAULT_COLLAPSED))
  const isCollapsed = (k: DateGroupKey) => (collapsed ?? localCollapsed).has(k)
  const toggleGroup = (k: DateGroupKey) => {
    if (onToggleGroup) {
      onToggleGroup(k)
      return
    }
    setLocalCollapsed((prev) => {
      const n = new Set(prev)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })
  }

  const groups = useMemo(() => {
    const map = new Map<DateGroupKey, QuestionAssignment[]>()
    for (const a of assignments) {
      const k = groupKeyFor(a)
      map.set(k, [...(map.get(k) ?? []), a])
    }
    return GROUP_ORDER.map((k) => ({ key: k, label: GROUP_LABELS[k], items: map.get(k) ?? [] })).filter(
      (g) => g.items.length > 0,
    )
  }, [assignments])

  return (
    <LayoutGroup id="task-list">
      <div className="space-y-6">
        {groups.map((g) => {
          const closed = isCollapsed(g.key)
          return (
            <motion.section key={g.key} layout="position" transition={spring.gentle} aria-labelledby={`group-${g.key}`}>
              <button
                type="button"
                onClick={() => toggleGroup(g.key)}
                aria-expanded={!closed}
                aria-controls={`group-body-${g.key}`}
                className="mb-2 -ml-1 inline-flex items-center gap-2 min-h-8 rounded-[var(--radius-sm)] pl-1 pr-2 hover:bg-[var(--bg-hover)] transition-colors duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[var(--text-tertiary)] transition-transform duration-fast ${closed ? '' : 'rotate-90'}`}
                  aria-hidden
                />
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: TONE[g.key] ?? 'var(--text-quaternary)' }}
                  aria-hidden
                />
                <h3
                  id={`group-${g.key}`}
                  className="type-small font-medium text-[var(--text-primary)] whitespace-nowrap"
                >
                  {t(g.label)}
                </h3>
                <span className="text-caption tabular-nums text-[var(--text-tertiary)]">{g.items.length}</span>
              </button>
              {!closed && (
                <div
                  id={`group-body-${g.key}`}
                  className="surface-paper overflow-hidden divide-y divide-[var(--border-subtle)]"
                >
                  {g.items.map((a) => (
                    <TaskRow
                      key={a.id}
                      ref={
                        registerRow
                          ? (n) => {
                              registerRow(a.id, n)
                            }
                          : undefined
                      }
                      assignment={a}
                      question={questionById.get(a.questionId)}
                      entity={entityById.get(a.entityId)}
                      expanded={expandedId === a.id}
                      focused={focusedId === a.id}
                      onToggle={() => {
                        onToggle(a.id)
                      }}
                      onUpdate={(patch) => onUpdate(a.id, patch)}
                      entities={entities}
                      members={members}
                    />
                  ))}
                </div>
              )}
            </motion.section>
          )
        })}
      </div>
    </LayoutGroup>
  )
}
