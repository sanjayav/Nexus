/**
 * Calculators data layer — query keys and TanStack Query hooks for the
 * calculator hub, the Scope 3 calculators and the PCAF portfolio.
 * Pages call these hooks; they never call `request()` themselves.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Scope3Method, Scope3MethodResult } from '../../calculators/scope3'
import { nexus } from '../../lib/api/collection'
import { ai, type AiEfMatchRequest } from '../../lib/api/ai'
import { heavyQuery } from '../../lib/queries/client'
import {
  activityApi,
  facilities,
  makeBrowserEFContext,
  pcaf,
  type PcafAssetClass,
  type PcafCreateAssetBody,
  type PcafPortfolioSummary,
} from './api'

export const calcKeys = {
  all: ['calculators'] as const,
  tree: (frameworkId: string) => ['calculators', 'tree', frameworkId] as const,
  facilities: () => ['calculators', 'facilities'] as const,
  pcaf: {
    all: ['calculators', 'pcaf'] as const,
    assets: (year: number) => ['calculators', 'pcaf', 'assets', year] as const,
    summary: (year: number) => ['calculators', 'pcaf', 'summary', year] as const,
  },
}

/** The questionnaire the line-item calculators attach to (GRI). */
export function useQuestionnaireTree(frameworkId = 'gri') {
  return useQuery({ queryKey: calcKeys.tree(frameworkId), queryFn: () => nexus.tree(frameworkId), ...heavyQuery })
}

/** Active facilities — the anchor for every activity-data row a calculator writes. */
export function useFacilities(enabled = true) {
  return useQuery({
    queryKey: calcKeys.facilities(),
    queryFn: async () => (await facilities.list()).filter((f) => f.is_active),
    enabled,
    staleTime: 5 * 60_000,
  })
}

// ── Scope 3 ─────────────────────────────────────────────────────────────────

/** Runs one Scope 3 method against the org's emission-factor library. */
export function useScope3Compute() {
  return useMutation({
    mutationFn: ({
      method,
      values,
    }: {
      method: Scope3Method
      values: Record<string, string>
    }): Promise<Scope3MethodResult> => Promise.resolve(method.compute(values, makeBrowserEFContext())),
  })
}

export function useSaveActivityData() {
  return useMutation({
    mutationFn: (payload: Parameters<typeof activityApi.saveActivityData>[0]) => activityApi.saveActivityData(payload),
  })
}

export function useEfMatch() {
  return useMutation({ mutationFn: (req: AiEfMatchRequest) => ai.matchEf(req) })
}

/** Records which AI suggestion the user accepted (audit trail only). */
export function useAcceptEfMatch() {
  return useMutation({ mutationFn: (matchId: string) => ai.acceptEfMatch(matchId) })
}

// ── PCAF ────────────────────────────────────────────────────────────────────

export function usePcafAssets(year: number, enabled = true) {
  return useQuery({
    queryKey: calcKeys.pcaf.assets(year),
    queryFn: () => pcaf.listAssets(year),
    enabled,
    ...heavyQuery,
  })
}

/** Portfolio summary, normalised so `by_asset_class` is always an array. */
export function usePcafSummary(year: number, enabled = true) {
  return useQuery({
    queryKey: calcKeys.pcaf.summary(year),
    queryFn: async (): Promise<PcafPortfolioSummary> => {
      const s = await pcaf.summary(year)
      return { ...s, by_asset_class: Array.isArray(s.by_asset_class) ? s.by_asset_class : [] }
    },
    enabled,
    ...heavyQuery,
  })
}

export function useCreatePcafAsset() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: PcafCreateAssetBody) => pcaf.createAsset(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: calcKeys.pcaf.all }),
  })
}

export function useDeletePcafAsset() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => pcaf.deleteAsset(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: calcKeys.pcaf.all }),
  })
}

/** Server-side recompute of one asset (the same maths, run by the API). */
export function usePcafVerify() {
  return useMutation({
    mutationFn: (body: { assetClass: PcafAssetClass; inputs: Record<string, unknown>; reportingYear: number }) =>
      pcaf.calculate(body),
  })
}

export function usePcafSyncToScope3() {
  return useMutation({
    mutationFn: (body: { reportingYear: number; facilityId: string }) => pcaf.syncToScope3(body),
  })
}
