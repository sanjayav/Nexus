/**
 * Reference data — query keys and hooks over ./api (conventions:
 * src/lib/queries/index.ts). The factor library is a heavy, slow-changing
 * list: no refetch on focus, five minutes fresh.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { heavyQuery } from '../../lib/queries/client'
import { invalidateEmissionFactors } from '../../components/factors'
import {
  dataStandardApi,
  factorLibraryApi,
  type NewEmissionFactor,
  type PreferredEmissionFactor,
  type VendorMatchRegion,
} from './api'

export const refDataKeys = {
  all: ['reference-data'] as const,
  factors: () => ['reference-data', 'emission-factors'] as const,
  standard: (frameworkId: string) => ['reference-data', 'disclosure-standard', frameworkId] as const,
}

export function useFactorLibrary() {
  return useQuery({ queryKey: refDataKeys.factors(), queryFn: () => factorLibraryApi.list(), ...heavyQuery })
}

export function useCreateFactor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: NewEmissionFactor) => factorLibraryApi.create(data),
    onSuccess: () => {
      // Factor pickers elsewhere (calculators, region panels) share a session cache.
      invalidateEmissionFactors()
      return qc.invalidateQueries({ queryKey: refDataKeys.factors() })
    },
  })
}

export function useDeleteFactor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => factorLibraryApi.remove(id),
    onSuccess: (_r, id) => {
      invalidateEmissionFactors()
      qc.setQueryData<PreferredEmissionFactor[]>(refDataKeys.factors(), (prev) => prev?.filter((r) => r.id !== id))
      // The preferred row of the group may change once one version is gone.
      return qc.invalidateQueries({ queryKey: refDataKeys.factors() })
    },
  })
}

export function useVendorFactorMatch() {
  return useMutation({
    mutationFn: ({ vendor, region }: { vendor: string; region: VendorMatchRegion }) =>
      factorLibraryApi.matchVendor(vendor, region),
  })
}

export function useDisclosureStandard(frameworkId: string) {
  return useQuery({
    queryKey: refDataKeys.standard(frameworkId),
    queryFn: () => dataStandardApi.disclosureStandard(frameworkId),
    ...heavyQuery,
  })
}
