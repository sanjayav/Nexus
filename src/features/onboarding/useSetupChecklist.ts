import { useCallback, useEffect, useState } from 'react'
import { setupChecklist, type SetupChecklistState, type SetupStepKey } from '../../lib/api'
import { hasPermission } from '../../lib/rbac'

/**
 * The one setup checklist (server-computed, api/_setup.ts). Shared by the
 * /setup page, the home card and the sidebar widget. Every step's `done` comes
 * from data on the server; nothing is ticked on the client.
 */
export const SETUP_STEP_ORDER: SetupStepKey[] = ['profile', 'entities', 'period', 'roles', 'invite', 'assign', 'kickoff']

/** Who owns setup: whoever may change the organisation (admin.org). */
export function isSetupOwner(user: { permissions?: string[] } | null | undefined): boolean {
  return hasPermission(user?.permissions ?? [], 'admin.org')
}

type Listener = (s: SetupChecklistState) => void
let cache: { at: number; p: Promise<SetupChecklistState> } | null = null
const listeners = new Set<Listener>()
const TTL = 20_000

function load(force = false): Promise<SetupChecklistState> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.p
  const p = setupChecklist.get()
  cache = { at: Date.now(), p }
  p.catch(() => { if (cache?.p === p) cache = null })
  return p
}

/** Push a fresh server state to every mounted consumer (after a save). */
export function publishSetupState(s: SetupChecklistState) {
  cache = { at: Date.now(), p: Promise.resolve(s) }
  for (const l of listeners) l(s)
}

export function invalidateSetup() {
  cache = null
}

export default function useSetupChecklist(enabled = true) {
  const [state, setState] = useState<SetupChecklistState | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let alive = true
    setError(null)
    load(nonce > 0).then(s => { if (alive) setState(s) }).catch(e => { if (alive) setError(e) })
    const l: Listener = s => { if (alive) setState(s) }
    listeners.add(l)
    return () => { alive = false; listeners.delete(l) }
  }, [enabled, nonce])

  const refresh = useCallback(() => { invalidateSetup(); setNonce(n => n + 1) }, [])
  const step = (k: SetupStepKey) => state?.steps.find(s => s.key === k)
  const next = state?.steps.find(s => !s.done) ?? null
  return {
    state,
    error,
    loading: enabled && !state && !error,
    refresh,
    step,
    next,
    pct: state ? Math.round((state.completed / state.total) * 100) : 0,
    isDone: Boolean(state?.kickoffAt),
  }
}
