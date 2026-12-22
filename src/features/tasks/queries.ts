/**
 * Tasks data layer — query keys and TanStack Query hooks for /my-tasks and
 * /work/calendar. The assignment lists themselves are org-wide shared data
 * (`useMyAssignments` / `useAssignments` in src/lib/queries); this module adds
 * the questionnaire tree, the regulatory calendar and the one write the task
 * list makes (an assignment patch from the inline answer panel or the board).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { assignmentsApi, type QuestionAssignment } from '../../lib/api/assignments'
import { nexus } from '../../lib/api/collection'
import { regulatoryCalendar } from '../../lib/api/regulatoryCalendar'
import { heavyQuery } from '../../lib/queries/client'
import { patchAssignmentCaches, queryKeys } from '../../lib/queries'

export const tasksKeys = {
  all: ['tasks'] as const,
  tree: (frameworkId: string) => ['tasks', 'tree', frameworkId] as const,
  /** Titles are rendered server-side in the request language, so the language is part of the key. */
  regulatory: (lang: string) => ['tasks', 'regulatory-calendar', lang] as const,
}

/** Question definitions for the active framework (context for the inline answer panel). */
export function useTaskQuestionTree(frameworkId: string) {
  return useQuery({ queryKey: tasksKeys.tree(frameworkId), queryFn: () => nexus.tree(frameworkId), ...heavyQuery })
}

/** China and global filing deadlines for the organisation's markets. */
export function useRegulatoryDeadlines() {
  const { i18n } = useTranslation()
  const lang = i18n.language || 'en'
  return useQuery({
    queryKey: tasksKeys.regulatory(lang),
    queryFn: async () => {
      const res = await regulatoryCalendar.get()
      return Array.isArray(res.items) ? res.items : []
    },
    staleTime: 10 * 60_000,
  })
}

export interface AssignmentPatchInput {
  id: string
  patch: Partial<QuestionAssignment>
}

/**
 * Patch one of my assignments. The server answers with the new row, which
 * replaces the cached copy at once (no flash back to the old status); both
 * assignment lists are then refreshed in the background.
 */
export function useUpdateMyAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: AssignmentPatchInput) => assignmentsApi.updateAssignment(id, patch),
    onSuccess: (row) => {
      if (row) patchAssignmentCaches(qc, row.id, row)
      // Background refresh: autosave must not wait for the org-wide list to refetch.
      void qc.invalidateQueries({ queryKey: queryKeys.assignments.all })
    },
  })
}
