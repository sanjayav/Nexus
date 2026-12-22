import { ReactNode, useCallback, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FrameworkContext, DEFAULT_FRAMEWORK_ID, getFramework } from './frameworks'
import { isConsoleOnly, useAuth } from './session/AuthContext'
import { orgApi } from './api/org'
import { queryKeys, useEnabledFrameworks } from './queries'

/**
 * Live framework state — no localStorage.
 *   - `enabled`  → org_framework_enablement (tenant-wide, admin-controlled), from the shared query cache
 *   - `active`   → users.preferred_framework_id (per user, persists across devices)
 *
 * `setActive` and `setEnabled` both write back to the server, so switching
 * devices or signing in on a new browser restores the same selection.
 */
export function FrameworkProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, refreshUser } = useAuth()
  const qc = useQueryClient()
  // Console-only operators have no tenant, so there is no enablement to read.
  const hasTenant = isAuthenticated && !isConsoleOnly(user)
  const enabledQuery = useEnabledFrameworks(hasTenant)

  // Safety net: never an empty selector (unavailable list → the default framework).
  const enabled = useMemo<string[]>(() => {
    if (!hasTenant || enabledQuery.isPending) return []
    const ids = enabledQuery.data ?? []
    return ids.length > 0 ? ids : [DEFAULT_FRAMEWORK_ID]
  }, [hasTenant, enabledQuery.isPending, enabledQuery.data])

  // Active framework — the user's preference while the org has it enabled;
  // otherwise the org's first enabled framework (a new China-market tenant
  // that enabled only CN-SSE must not land on an empty GRI view).
  const active = useMemo(() => {
    const usable = (id: string | undefined) => {
      const fw = id ? getFramework(id) : undefined
      return fw && fw.status === 'active' ? fw : undefined
    }
    const preferred = usable(user?.preferredFrameworkId)
    if (preferred && (enabled.length === 0 || enabled.includes(preferred.id))) return preferred
    for (const id of enabled) {
      const fw = usable(id)
      if (fw) return fw
    }
    return preferred ?? getFramework(DEFAULT_FRAMEWORK_ID)!
  }, [user?.preferredFrameworkId, enabled])

  const setActive = useCallback(
    async (id: string) => {
      const fw = getFramework(id)
      if (!fw || fw.status !== 'active') return
      try {
        await orgApi.setPreferredFramework(id)
        await refreshUser() // pulls the user record with the new preferred_framework_id
      } catch {
        /* the selector keeps the previous choice */
      }
    },
    [refreshUser],
  )

  const setEnabled = useCallback(
    async (ids: string[]) => {
      const current = new Set(enabled)
      const next = new Set(ids)
      try {
        await Promise.all([
          ...[...next].filter((x) => !current.has(x)).map((id) => orgApi.enableFramework(id)),
          ...[...current].filter((x) => !next.has(x)).map((id) => orgApi.disableFramework(id)),
        ])
        qc.setQueryData(queryKeys.org.enabledFrameworks(), ids)
      } catch {
        /* keep the server's list */
      }
      await qc.invalidateQueries({ queryKey: queryKeys.org.enabledFrameworks() })
    },
    [enabled, qc],
  )

  const value = useMemo(
    () => ({
      active,
      setActive: (id: string) => {
        void setActive(id)
      },
      enabled,
      setEnabled: (ids: string[]) => {
        void setEnabled(ids)
      },
    }),
    [active, enabled, setActive, setEnabled],
  )

  return <FrameworkContext.Provider value={value}>{children}</FrameworkContext.Provider>
}
