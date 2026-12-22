import { forwardRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Calendar, ChevronDown } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { OrgEntity, OrgMember } from '../../../lib/api/org'
import { getFramework } from '../../../lib/frameworks'
import { itemLabel } from '../../../lib/itemLabel'
import { itemSectionLabel } from '../../../components/value-entry/labels'
import { StatusPill } from '../../../ui'
import { collapseMotion, spring } from '../../../ui/motion'
import AnswerPanel from './AnswerPanel'
import ReturnedNote from '../../../components/shared/ReturnedNote'
import { isOverdue, daysUntilDue, deadlineLabel, synthesizeQuestion } from './shared'

export interface TaskRowProps {
  assignment: QuestionAssignment
  question: NexusQuestionnaireItem | undefined
  entity: OrgEntity | undefined
  expanded: boolean
  focused?: boolean
  onToggle: () => void
  onUpdate: (patch: Partial<QuestionAssignment>) => Promise<void> | void
  entities: OrgEntity[]
  members: OrgMember[]
}

/**
 * One task in the list: title, then code · framework · section · entity;
 * the deadline in words and the status on the right. A task that was sent
 * back carries the reviewer's note under its title. The header expands the
 * inline answer panel. The row has a `layoutId`, so when a submit moves it
 * to "Submitted" it glides there instead of jumping.
 */
const TaskRow = forwardRef<HTMLDivElement, TaskRowProps>(function TaskRow(
  { assignment: a, question, entity, expanded, focused = false, onToggle, onUpdate, entities, members },
  ref,
) {
  const { t, i18n } = useTranslation()
  const overdue = isOverdue(a)
  const d = daysUntilDue(a.due_date)
  const closed = a.status === 'submitted' || a.status === 'reviewed' || a.status === 'approved'
  const dueSoon = !overdue && !closed && d != null && d <= 7
  const fw = getFramework(a.framework_id)
  const deadline = a.due_date ? deadlineLabel(a.due_date, a.status, t, i18n.language) : null
  const label = itemLabel(a, i18n.language)

  return (
    <motion.div
      ref={ref}
      layout="position"
      layoutId={`task-row-${a.id}`}
      transition={spring.gentle}
      data-task-id={a.id}
      data-focused={focused || undefined}
      className={`relative ${expanded ? 'bg-[var(--bg-secondary)]' : ''}`}
    >
      {focused && (
        <span aria-hidden className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-[var(--color-signal)]" />
      )}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-label={
          t('tasks.row.aria', {
            code: a.gri_code,
            item: label,
            entity: entity?.name ?? t('tasks.row.unknownEntityLower'),
            status: t(`workflowStatus.status.${a.status}`),
          }) +
          (overdue ? t('tasks.row.ariaOverdue') : '') +
          (deadline ? `, ${deadline}` : '')
        }
        className={`w-full text-left px-4 sm:px-5 py-3 min-h-[60px] flex items-center gap-x-4 gap-y-2 flex-wrap sm:flex-nowrap transition-colors duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] focus-visible:ring-inset ${
          focused ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
        }`}
      >
        <span className="min-w-0 flex-1 basis-full sm:basis-auto block">
          <span className="block type-body font-medium text-[var(--text-primary)] line-clamp-2 sm:line-clamp-1">
            {label}
          </span>
          <span className="mt-0.5 flex items-center gap-x-2 gap-y-0.5 flex-wrap text-caption text-[var(--text-tertiary)] min-w-0">
            <span className="font-mono tabular-nums text-[var(--text-secondary)]">{a.gri_code}</span>
            {fw && <span className="whitespace-nowrap">{fw.code}</span>}
            {question?.section && (
              <>
                <span aria-hidden>·</span>
                <span className="truncate">{itemSectionLabel(t, question)}</span>
              </>
            )}
            <span aria-hidden>·</span>
            <span className="truncate">{entity?.name ?? t('tasks.row.unknownEntity')}</span>
          </span>
          {a.status === 'rejected' && <ReturnedNote note={a.comment} variant="inline" className="mt-1.5" />}
        </span>

        <span className="flex items-center gap-2 ml-auto flex-shrink-0">
          {deadline &&
            (closed ? (
              <span className="text-caption text-[var(--text-tertiary)] tabular-nums whitespace-nowrap">
                {deadline}
              </span>
            ) : (
              <StatusPill
                tone={overdue ? 'danger' : dueSoon ? 'warning' : 'neutral'}
                icon={<Calendar aria-hidden />}
                size="sm"
              >
                {deadline}
              </StatusPill>
            ))}
          <StatusPill status={a.status} size="sm" layoutId={`task-pill-${a.id}`} />
          <ChevronDown
            className={`w-4 h-4 text-[var(--text-tertiary)] transition-transform duration-fast ${expanded ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div key="panel" {...collapseMotion}>
            <div className="px-4 sm:px-5 pb-5 pt-2">
              <AnswerPanel
                assignment={a}
                question={question ?? synthesizeQuestion(a)}
                onUpdate={onUpdate}
                entities={entities}
                members={members}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
})

export default TaskRow
