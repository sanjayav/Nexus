/**
 * Materiality — query keys and hooks over ./api. Topic edits are optimistic
 * (the matrix and verdicts move at once) and roll back when the save fails.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { materialityApi, type IroBody, type MaterialityData, type Topic } from './api'
import { topicBody } from './model'

export const materialityKeys = {
  all: ['materiality'] as const,
  overview: () => ['materiality', 'overview'] as const,
}

export function useMateriality() {
  return useQuery({ queryKey: materialityKeys.overview(), queryFn: () => materialityApi.load() })
}

export function useSaveTopic() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ topic, patch }: { topic: Topic; patch: Partial<Topic> }) =>
      materialityApi.saveTopic(topicBody(topic, patch)),
    onMutate: async ({ topic, patch }) => {
      await qc.cancelQueries({ queryKey: materialityKeys.overview() })
      const before = qc.getQueryData<MaterialityData>(materialityKeys.overview())
      qc.setQueryData<MaterialityData>(
        materialityKeys.overview(),
        (prev) => prev && { ...prev, topics: prev.topics.map((x) => (x.id === topic.id ? { ...x, ...patch } : x)) },
      )
      return { before }
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(materialityKeys.overview(), ctx.before)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: materialityKeys.all }),
  })
}

export interface NewTopic {
  frameworkId: string
  name: string
  category: string
  linked?: string[]
}

export function useCreateTopic() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (n: NewTopic) =>
      materialityApi.saveTopic({
        framework_id: n.frameworkId,
        topic_name: n.name,
        topic_category: n.category,
        linked_gri_codes: n.linked ?? [],
        dma_status: 'identified',
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: materialityKeys.all }),
  })
}

export function useAddIro() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: IroBody) => materialityApi.addIro(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: materialityKeys.all }),
  })
}

export function useRateStakeholder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: materialityApi.rateStakeholder,
    onSuccess: () => qc.invalidateQueries({ queryKey: materialityKeys.all }),
  })
}

export function useFinalizeMateriality() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => materialityApi.finalize(),
    onSuccess: () => qc.invalidateQueries({ queryKey: materialityKeys.all }),
  })
}
