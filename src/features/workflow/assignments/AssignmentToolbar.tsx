import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Columns, GitBranch, List, Network, Search } from 'lucide-react'
import type { OrgEntity } from '../../../lib/api/org'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { Input, SegmentedControl, Select, TableToolbar } from '../../../ui'
import { STATUSES, isCollectingEntity, type StatusFilter, type ViewMode } from './model'
import type { AssignmentFilterState } from './useAssignmentFilters'

const VIEW_ICONS: Record<ViewMode, typeof List> = { list: List, kanban: Columns, tree: GitBranch, network: Network }

/**
 * Search on the left, status and entity filters at their natural width, the
 * view switch on the right. Wraps cleanly on narrow screens.
 */
export default function AssignmentToolbar({
  state,
  entities,
  assignments,
}: {
  state: AssignmentFilterState
  entities: OrgEntity[]
  assignments: QuestionAssignment[]
}) {
  const { t, i18n } = useTranslation()
  const { filters, setQuery, setStatus, setEntity, view, setView } = state

  // Plants and offices, plus any other entity that already holds assignments.
  const entityOptions = useMemo(() => {
    const used = new Set(assignments.map((a) => a.entityId))
    return entities
      .filter((e) => isCollectingEntity(e) || used.has(e.id))
      .sort((a, b) => a.name.localeCompare(b.name, i18n.language))
      .map((e) => ({ value: e.id, label: e.name }))
  }, [entities, assignments, i18n.language])

  const statusOptions = [
    { value: 'all', label: t('assignments.allStatuses') },
    { value: 'overdue', label: t('assignments.stats.overdue') },
    ...STATUSES.map((s) => ({ value: s, label: t(`workflowStatus.status.${s}`) })),
  ]

  return (
    <TableToolbar
      search={
        <Input
          size="sm"
          type="search"
          icon={<Search />}
          value={filters.query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('assignments.searchPlaceholder')}
          aria-label={t('assignments.searchPlaceholder')}
        />
      }
      filters={
        <>
          <Select
            size="sm"
            className="w-[168px]"
            value={filters.status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            aria-label={t('assignments.filterStatus')}
            options={statusOptions}
          />
          <Select
            size="sm"
            className="w-[200px]"
            value={filters.entity}
            onChange={(e) => setEntity(e.target.value)}
            aria-label={t('assignments.filterEntity')}
            options={[{ value: 'all', label: t('assignments.allEntities') }, ...entityOptions]}
          />
        </>
      }
      actions={
        <SegmentedControl<ViewMode>
          aria-label={t('assignments.view.aria')}
          value={view}
          onChange={setView}
          options={(Object.keys(VIEW_ICONS) as ViewMode[]).map((v) => {
            const Icon = VIEW_ICONS[v]
            return {
              value: v,
              icon: <Icon aria-hidden />,
              ariaLabel: t(`assignments.view.${v}`),
              label: <span className="hidden xl:inline">{t(`assignments.view.${v}`)}</span>,
            }
          })}
        />
      }
    />
  )
}
