import { useMemo } from 'react'
import { useFramework } from '../../../lib/frameworks'
import { useMyAssignments } from '../../../lib/queries'

/**
 * The tasks My Tasks and the calendar show: the user's assignments in the
 * active framework. When that framework holds none of them but others do,
 * every task is in scope (`widened`), so the pages never claim "nothing
 * assigned" to someone with work under another framework.
 */
export function useMyTaskScope() {
  const { active: framework } = useFramework()
  const query = useMyAssignments()
  const scope = useMemo(() => {
    const all = query.data ?? []
    const inFramework = all.filter((a) => a.framework_id === framework.id)
    const widened = inFramework.length === 0 && all.length > 0
    return { tasks: widened ? all : inFramework, widened }
  }, [query.data, framework.id])
  return { query, framework, ...scope }
}
