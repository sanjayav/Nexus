import { useCallback, useMemo, useState } from 'react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import {
  DEFAULT_COLLAPSED,
  groupKeyFor,
  matchesFilter,
  sortForList,
  type DateGroupKey,
  type FilterState,
  type ViewMode,
} from '../components/shared'

/**
 * View state of the task list: stats-strip filter, list / board / calendar,
 * a one-day filter (from the calendar or `?day=`), the expanded row and the
 * collapsed date groups. `filtered` is in screen order so j/k walks down the
 * page; `navigable` drops rows hidden in collapsed groups.
 */
export function useTaskListState(tasks: QuestionAssignment[]) {
  const [filter, setFilter] = useState<FilterState>('all')
  const [view, setView] = useState<ViewMode>('list')
  const [dayFilter, setDayFilter] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<DateGroupKey>>(() => new Set(DEFAULT_COLLAPSED))

  const filtered = useMemo(
    () => sortForList(tasks.filter((a) => (!dayFilter || a.due_date === dayFilter) && matchesFilter(a, filter))),
    [tasks, filter, dayFilter],
  )
  const navigable = useMemo(
    () => (view === 'list' ? filtered.filter((a) => !collapsed.has(groupKeyFor(a))) : []),
    [filtered, collapsed, view],
  )

  const expandGroup = useCallback((k: DateGroupKey) => {
    setCollapsed((prev) => {
      if (!prev.has(k)) return prev
      const next = new Set(prev)
      next.delete(k)
      return next
    })
  }, [])

  const toggleGroup = useCallback((k: DateGroupKey) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }, [])

  const chooseFilter = useCallback(
    (f: FilterState) => {
      setFilter(f)
      setDayFilter(null)
      if (f === 'approved') expandGroup('done')
    },
    [expandGroup],
  )

  const pickDay = useCallback((iso: string) => {
    setDayFilter(iso)
    setView('list')
  }, [])

  const clearFilters = useCallback(() => {
    setFilter('all')
    setDayFilter(null)
  }, [])

  /** Make one task visible and expanded: list view, no filter hiding it, its group open. */
  const reveal = useCallback(
    (a: QuestionAssignment) => {
      setView('list')
      setFilter('all')
      setDayFilter(null)
      expandGroup(groupKeyFor(a))
      setExpanded(a.id)
    },
    [expandGroup],
  )

  const toggleExpanded = useCallback((id: string) => setExpanded((prev) => (prev === id ? null : id)), [])

  return {
    filter,
    chooseFilter,
    view,
    setView,
    dayFilter,
    setDayFilter,
    pickDay,
    clearFilters,
    expanded,
    setExpanded,
    toggleExpanded,
    collapsed,
    toggleGroup,
    expandGroup,
    reveal,
    filtered,
    navigable,
  }
}

export type TaskListState = ReturnType<typeof useTaskListState>
