import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { platform, type PaidPlan, type UpgradeRequestPatch, type UpgradeRequestRow } from './api'

export const consoleKeys = {
  all: ['console'] as const,
  tenants: () => ['console', 'tenants'] as const,
  tenant: (id: string) => ['console', 'tenant', id] as const,
  requests: () => ['console', 'upgrade-requests'] as const,
  audit: () => ['console', 'audit'] as const,
  meta: () => ['console', 'meta'] as const,
}

export function useTenants() {
  return useQuery({ queryKey: consoleKeys.tenants(), queryFn: () => platform.tenants() })
}

export function useTenant(id: string | null) {
  return useQuery({
    queryKey: consoleKeys.tenant(id ?? ''),
    queryFn: () => platform.tenant(id ?? ''),
    enabled: Boolean(id),
  })
}

export function useUpgradeRequests() {
  return useQuery({ queryKey: consoleKeys.requests(), queryFn: () => platform.upgradeRequests() })
}

export function useOperatorAudit(enabled: boolean) {
  return useQuery({ queryKey: consoleKeys.audit(), queryFn: () => platform.audit(), enabled })
}

/** Anything an operator changes on a tenant can move its row, its requests and the audit: refresh all console data. */
function useInvalidateConsole() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: consoleKeys.all })
}

/** Mark contacted / decline / convert a request. The server answers with the updated row. */
export function useUpdateUpgradeRequest() {
  const qc = useQueryClient()
  const invalidate = useInvalidateConsole()
  return useMutation({
    mutationFn: (patch: UpgradeRequestPatch) => platform.updateUpgradeRequest(patch),
    onSuccess: (row) => {
      qc.setQueryData<UpgradeRequestRow[]>(consoleKeys.requests(), (prev) =>
        prev?.map((r) => (r.id === row.id ? { ...r, ...row } : r)),
      )
      return invalidate()
    },
  })
}

export function useExtendTrial() {
  const invalidate = useInvalidateConsole()
  return useMutation({
    mutationFn: (v: { id: string; days: number; reason?: string }) => platform.extendTrial(v.id, v.days, v.reason),
    onSuccess: () => invalidate(),
  })
}

export function useConvertToFull() {
  const invalidate = useInvalidateConsole()
  return useMutation({
    mutationFn: (v: { id: string; plan: PaidPlan; seats?: number | null; reason?: string }) =>
      platform.convertToFull(v.id, v.plan, v.seats, v.reason),
    onSuccess: () => invalidate(),
  })
}

/** Tenant actions that predate the trial (suspend, reactivate, resend invite, support access). */
export function useTenantAction() {
  const invalidate = useInvalidateConsole()
  return useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => invalidate(),
  })
}
