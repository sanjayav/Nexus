import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import {
  NO_FILTERS,
  STATUSES,
  VIEW_MODES,
  filterAssignments,
  type AssignmentFilters,
  type StatusFilter,
  type ViewMode,
} from './model'

const VIEW_KEY = 'aeiforo_assignment_view'

function readView(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return VIEW_MODES.includes(v as ViewMode) ? (v as ViewMode) : 'list'
  } catch {
    return 'list'
  }
}

const isStatusFilter = (v: unknown): v is StatusFilter =>
  v === 'all' || v === 'overdue' || STATUSES.includes(v as never)

/** The shape SavedViewsBar stores for this page (kept stable for existing saved views). */
export interface SavedAssignmentView {
  query?: string
  filterStatus?: StatusFilter
  filterEntity?: string
}

/**
 * Filter state for the assignment manager: search, status, entity and the
 * view mode (remembered per browser). Returns the filtered rows.
 */
export function useAssignmentFilters(rows: QuestionAssignment[]) {
  const { i18n } = useTranslation()
  const [filters, setFilters] = useState<AssignmentFilters>(NO_FILTERS)
  const [view, setView] = useState<ViewMode>(readView)

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view)
    } catch {
      /* private mode: not remembered */
    }
  }, [view])

  const filtered = useMemo(() => filterAssignments(rows, filters, i18n.language), [rows, filters, i18n.language])

  const setQuery = useCallback((query: string) => setFilters((f) => ({ ...f, query })), [])
  const setStatus = useCallback((status: StatusFilter) => setFilters((f) => ({ ...f, status })), [])
  const setEntity = useCallback((entity: string) => setFilters((f) => ({ ...f, entity })), [])
  const clear = useCallback(() => setFilters(NO_FILTERS), [])

  const saved: SavedAssignmentView = useMemo(
    () => ({ query: filters.query, filterStatus: filters.status, filterEntity: filters.entity }),
    [filters],
  )
  const applySaved = useCallback((v: SavedAssignmentView) => {
    setFilters((f) => ({
      query: typeof v.query === 'string' ? v.query : f.query,
      status: isStatusFilter(v.filterStatus) ? v.filterStatus : f.status,
      entity: typeof v.filterEntity === 'string' ? v.filterEntity : f.entity,
    }))
  }, [])

  return {
    filters,
    filtered,
    active: filters.query !== '' || filters.status !== 'all' || filters.entity !== 'all',
    setQuery,
    setStatus,
    setEntity,
    clear,
    view,
    setView,
    saved,
    applySaved,
  }
}

export type AssignmentFilterState = ReturnType<typeof useAssignmentFilters>
