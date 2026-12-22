import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nexus } from '../../../lib/api/collection'
import { useFramework } from '../../../lib/frameworks'
import { heavyQuery } from '../../../lib/queries/client'
import { useAssignments, useEntities, usePeriods } from '../../../lib/queries'
import { buildHub, unassignedCount } from './model'

export const hubKeys = {
  all: ['workflow-hub'] as const,
  tree: (frameworkId: string) => ['workflow-hub', 'tree', frameworkId] as const,
}

/**
 * Data for /workflow: the shared assignment, period and entity lists (no
 * extra requests when another page loaded them) plus the questionnaire, used
 * only for the "not assigned yet" note. Scope is the active framework; when
 * it has no assignments but others do, every framework is shown (`widened`).
 */
export function useWorkflowHub() {
  const { active: framework } = useFramework()
  const assignments = useAssignments()
  const periods = usePeriods()
  const entities = useEntities()
  const tree = useQuery({
    queryKey: hubKeys.tree(framework.id),
    queryFn: () => nexus.tree(framework.id),
    ...heavyQuery,
  })

  const model = useMemo(() => {
    if (!assignments.data || !periods.data) return null
    const inFramework = assignments.data.some((a) => a.framework_id === framework.id)
    const ids =
      inFramework || assignments.data.length === 0
        ? [framework.id]
        : [...new Set(assignments.data.map((a) => a.framework_id))]
    return buildHub(assignments.data, periods.data, ids)
  }, [assignments.data, periods.data, framework.id])

  const widened = model !== null && !model.frameworkIds.includes(framework.id)
  const coverage = useMemo(
    () => (model && !widened && tree.data ? unassignedCount(tree.data, model.assignments) : null),
    [model, widened, tree.data],
  )
  const entityName = useMemo(() => new Map((entities.data ?? []).map((e) => [e.id, e.name])), [entities.data])

  return {
    framework,
    model,
    widened,
    coverage,
    entityName,
    loading: assignments.isPending || periods.isPending,
    error: assignments.error ?? periods.error,
    retry: () => {
      void assignments.refetch()
      void periods.refetch()
    },
  }
}
