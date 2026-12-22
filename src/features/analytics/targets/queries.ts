/**
 * Climate targets — query keys and hooks over ../api. Read by /admin/targets
 * and the analytics overview (target gap).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { targetsApi, type OrgTarget } from '../api'

export const targetKeys = {
  all: ['targets'] as const,
  list: () => ['targets', 'list'] as const,
}

export function useTargets() {
  return useQuery({ queryKey: targetKeys.list(), queryFn: () => targetsApi.listTargets() })
}

export type TargetInput = Parameters<typeof targetsApi.upsertTarget>[0]

export function useSaveTarget() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: TargetInput) => targetsApi.upsertTarget(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: targetKeys.all }),
  })
}

export function useRemoveTarget() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => targetsApi.removeTarget(id),
    onSuccess: (_r, id) => {
      qc.setQueryData<OrgTarget[]>(targetKeys.list(), (prev) => prev?.filter((x) => x.id !== id))
      return qc.invalidateQueries({ queryKey: targetKeys.all })
    },
  })
}
