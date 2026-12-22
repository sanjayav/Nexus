import type { SetupStepKey } from '../../lib/api/tenancy'
import { hasPermission } from '../../lib/rbac'
import { useRefreshSetup, useSetupChecklistQuery } from './queries'

/**
 * The one setup checklist (server-computed, server/setup/state.ts). Shared by the
 * /setup page, the home card and the sidebar widget through one cached query.
 * Every step's `done` comes from data on the server; nothing is ticked on the client.
 */
export const SETUP_STEP_ORDER: SetupStepKey[] = [
  'profile',
  'entities',
  'period',
  'roles',
  'invite',
  'assign',
  'kickoff',
]

/** Who owns setup: whoever may change the organisation (admin.org). */
export function isSetupOwner(user: { permissions?: string[] } | null | undefined): boolean {
  return hasPermission(user?.permissions ?? [], 'admin.org')
}

export function isSetupStep(v: string | null): v is SetupStepKey {
  return v !== null && (SETUP_STEP_ORDER as string[]).includes(v)
}

export default function useSetupChecklist(enabled = true) {
  const q = useSetupChecklistQuery(enabled)
  const refresh = useRefreshSetup()
  const state = q.data ?? null
  const next = state?.steps.find((s) => !s.done) ?? null
  return {
    state,
    error: q.error,
    loading: enabled && q.isPending,
    refresh: () => void refresh(),
    step: (k: SetupStepKey) => state?.steps.find((s) => s.key === k),
    next,
    pct: state ? Math.round((state.completed / state.total) * 100) : 0,
    isDone: Boolean(state?.kickoffAt),
  }
}
