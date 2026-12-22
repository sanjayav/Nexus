import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { OrgEntity, OrgMember } from '../../../lib/api/org'
import { EmptyState } from '../../../ui'
import type { TaskListState } from '../hooks/useTaskListState'
import DateGroupedList from './DateGroupedList'
import TaskBoard from './TaskBoard'
import TaskCalendar from './TaskCalendar'

interface TaskViewsProps {
  state: TaskListState
  /** Every task in scope (the calendar ignores the strip filter). */
  tasks: QuestionAssignment[]
  questionById: Map<string, NexusQuestionnaireItem>
  entityById: Map<string, OrgEntity>
  entities: OrgEntity[]
  members: OrgMember[]
  focusedId: string | null
  registerRow: (id: string, node: HTMLDivElement | null) => void
  onUpdate: (id: string, patch: Partial<QuestionAssignment>) => Promise<void>
  onMove: (id: string, patch: Partial<QuestionAssignment>) => Promise<void>
  onOpen: (id: string) => void
}

/** The body of My Tasks: the date-grouped list, the status board or the month grid. */
export default function TaskViews({
  state,
  tasks,
  questionById,
  entityById,
  entities,
  members,
  focusedId,
  registerRow,
  onUpdate,
  onMove,
  onOpen,
}: TaskViewsProps) {
  const { t } = useTranslation()
  const { view, filtered, filter, dayFilter } = state

  if (view === 'calendar') return <TaskCalendar assignments={tasks} onPickDay={state.pickDay} />

  if (filtered.length === 0) {
    return (
      <EmptyState
        variant="filtered"
        framed
        title={filter === 'all' && !dayFilter ? t('tasks.empty.nothingInView') : t('tasks.empty.nothingInBucket')}
        body={t('tasks.empty.filteredBody')}
        onClearFilters={state.clearFilters}
      />
    )
  }

  if (view === 'board') {
    return <TaskBoard assignments={filtered} entityById={entityById} onUpdate={onMove} onOpen={onOpen} />
  }

  return (
    <DateGroupedList
      assignments={filtered}
      questionById={questionById}
      entityById={entityById}
      entities={entities}
      members={members}
      expandedId={state.expanded}
      focusedId={focusedId}
      onToggle={state.toggleExpanded}
      onUpdate={onUpdate}
      registerRow={registerRow}
      collapsed={state.collapsed}
      onToggleGroup={state.toggleGroup}
    />
  )
}
