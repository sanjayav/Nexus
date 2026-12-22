/** Group roll-up — the framework's questionnaire tree (entities and assignments come from useOrgData). */
import { useQuery } from '@tanstack/react-query'
import { nexus } from '../../../lib/api/collection'

export const rollupKeys = {
  all: ['rollup'] as const,
  tree: (frameworkId: string) => ['rollup', 'tree', frameworkId] as const,
}

export function useQuestionTree(frameworkId: string) {
  return useQuery({
    queryKey: rollupKeys.tree(frameworkId),
    queryFn: async () => {
      const tree = await nexus.tree(frameworkId)
      return Array.isArray(tree) ? tree : []
    },
  })
}
