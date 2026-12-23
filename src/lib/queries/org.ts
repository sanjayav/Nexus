import { useCallback, useMemo } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { orgDisplayName, orgLegalName } from '../../../shared/org/displayName'
import { orgApi, type ActiveReportingYear, type OrgBrand, type OrgEntity, type OrgMember } from '../api/org'
import { assignmentsApi, type QuestionAssignment } from '../api/assignments'
import { orgSettings, type OrgMarket, type OrgSettingsResponse } from '../api/orgSettings'
import { errorMessage } from '../http/client'
import { hasToken } from '../session/session'
import { heavyQuery } from './client'
import { queryKeys } from './keys'

/*
 * Org-wide data that many pages read. One cached copy per session: the
 * first page to ask fetches it, every other page (and every revisit within
 * the stale time) reuses it. After a write, invalidate the key you changed:
 *
 *   const qc = useQueryClient()
 *   await orgApi.addEntity(…)
 *   await qc.invalidateQueries({ queryKey: queryKeys.org.entities() })
 */

/** Org-wide data refreshes rarely: five minutes before a background refetch. */
const ORG_STALE = 5 * 60_000

export function useEntities() {
  return useQuery({ queryKey: queryKeys.org.entities(), queryFn: () => orgApi.listEntities(), staleTime: ORG_STALE })
}

export function useMembers() {
  return useQuery({ queryKey: queryKeys.org.members(), queryFn: () => orgApi.listMembers(), staleTime: ORG_STALE })
}

export function usePeriods() {
  return useQuery({ queryKey: queryKeys.org.periods(), queryFn: () => orgApi.listPeriods(), staleTime: ORG_STALE })
}

/** Framework ids the organisation has enabled. */
export function useEnabledFrameworks(enabled = true) {
  return useQuery({
    queryKey: queryKeys.org.enabledFrameworks(),
    queryFn: () => orgApi.listEnabledFrameworks(),
    staleTime: ORG_STALE,
    enabled,
  })
}

export function useOrgSettings() {
  return useQuery({ queryKey: queryKeys.org.settings(), queryFn: () => orgSettings.get(), staleTime: ORG_STALE })
}

/**
 * Every assignment in scope — a large list, so it opts out of focus refetches.
 * Needs `workflow.view`; callers outside a permission-guarded page pass `enabled`.
 */
export function useAssignments(enabled = true) {
  return useQuery({
    queryKey: queryKeys.assignments.list(),
    queryFn: () => assignmentsApi.listAssignments(),
    ...heavyQuery,
    enabled,
  })
}

export function useMyAssignments() {
  return useQuery({ queryKey: queryKeys.assignments.mine(), queryFn: () => assignmentsApi.myAssignments() })
}

/**
 * Write a change to one assignment into every cached assignment list (mine
 * and the org-wide list), so My Tasks, the spreadsheet, the disclosure editor
 * and the entry page agree without a refetch. `patch` merges into the cached
 * row; pass the server's row to replace it wholesale.
 */
export function patchAssignmentCaches(qc: QueryClient, id: string, patch: Partial<QuestionAssignment>): void {
  const apply = (rows: QuestionAssignment[] | undefined) => rows?.map((r) => (r.id === id ? { ...r, ...patch } : r))
  qc.setQueryData<QuestionAssignment[]>(queryKeys.assignments.mine(), apply)
  qc.setQueryData<QuestionAssignment[]>(queryKeys.assignments.list(), apply)
}

/** `patchAssignmentCaches` bound to the app's query client. */
export function usePatchAssignmentCache() {
  const qc = useQueryClient()
  return useCallback((id: string, patch: Partial<QuestionAssignment>) => patchAssignmentCaches(qc, id, patch), [qc])
}

// ─── Composite: entities + members + assignments ───────────────────────────

export interface OrgData {
  entities: OrgEntity[]
  members: OrgMember[]
  assignments: QuestionAssignment[]
}

export interface OrgDataState {
  data: OrgData | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

/**
 * The org tree, membership and every assignment, from the shared cache.
 * `data` is null until all three have loaded; `reload()` refetches all three.
 */
export function useOrgData(): OrgDataState {
  const entities = useEntities()
  const members = useMembers()
  const assignments = useAssignments()
  const qc = useQueryClient()

  const data = useMemo<OrgData | null>(
    () =>
      entities.data && members.data && assignments.data
        ? { entities: entities.data, members: members.data, assignments: assignments.data }
        : null,
    [entities.data, members.data, assignments.data],
  )
  const failed = entities.error ?? members.error ?? assignments.error
  const reload = useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.org.entities() }),
      qc.invalidateQueries({ queryKey: queryKeys.org.members() }),
      qc.invalidateQueries({ queryKey: queryKeys.assignments.list() }),
    ])
  }, [qc])

  return {
    data,
    loading: entities.isPending || members.isPending || assignments.isPending,
    error: failed ? errorMessage(failed) : null,
    reload,
  }
}

// ─── Market context ────────────────────────────────────────────────────────

export interface OrgMarketState {
  loading: boolean
  market: OrgMarket
  isCn: boolean
  /** CN-SSE topic mapping applies (cn-sse enabled OR market cn). */
  cnSse: boolean
  enabled: string[]
  settings: OrgSettingsResponse | null
  aiEnabled: boolean
  aiDisabledReason: 'deployment' | 'organisation' | null
  refresh: () => void
}

/**
 * The organisation's market context for region-aware screens. Fails soft: if
 * settings cannot be read the global defaults apply (never an error screen).
 */
export function useOrgMarket(): OrgMarketState {
  const settings = useOrgSettings()
  const frameworks = useEnabledFrameworks()
  const qc = useQueryClient()
  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.org.settings() })
    void qc.invalidateQueries({ queryKey: queryKeys.org.enabledFrameworks() })
  }, [qc])

  const s = settings.data ?? null
  const enabled = frameworks.data ?? []
  const market: OrgMarket = s?.settings?.market === 'cn' ? 'cn' : 'global'
  return {
    loading: settings.isPending || frameworks.isPending,
    market,
    isCn: market === 'cn',
    cnSse: market === 'cn' || enabled.includes('cn-sse'),
    enabled,
    settings: s,
    // Unknown (settings unavailable) → treat as enabled; the AI endpoint itself
    // reports "not configured" truthfully.
    aiEnabled: s?.ai ? s.ai.enabled : true,
    aiDisabledReason: s?.ai?.disabled_reason ?? null,
    refresh,
  }
}

// ─── Brand ─────────────────────────────────────────────────────────────────

const BRAND_FALLBACK: OrgBrand = {
  name: 'Nexus',
  legal_name: null,
  thai_name: null,
  country: null,
  primary_color: '#047857',
  secondary_color: '#134E5A',
  logo_mark: null,
  industry: null,
  headquarters: null,
  website: null,
}

/** The tenant's name and brand, named in the UI language. Renders the Nexus fallback until loaded (no layout jump). */
export function useOrgBrand(): OrgBrand {
  const q = useQuery({
    queryKey: queryKeys.org.brand(),
    queryFn: () => orgApi.tenantBrand(),
    staleTime: 30 * 60_000,
    enabled: hasToken(),
  })
  // The registered Chinese names show under a Chinese UI; callers read `name` / `legal_name` either way.
  const { i18n } = useTranslation()
  const lng = i18n.language
  return useMemo(() => {
    const brand = { ...BRAND_FALLBACK, ...(q.data ?? {}) }
    return { ...brand, name: orgDisplayName(brand, lng), legal_name: orgLegalName(brand, lng) }
  }, [q.data, lng])
}

// ─── Reporting year ────────────────────────────────────────────────────────

export type ActiveReportingYearState =
  | { kind: 'loading' }
  | { kind: 'ready'; year: ActiveReportingYear }
  /** The organisation has no open reporting year — show the Reporting Periods empty state. */
  | { kind: 'none' }
  | { kind: 'error'; error: string }

/** The organisation's open reporting year (GET /api/reporting-year/active). */
export function useActiveReportingYear(): ActiveReportingYearState & { reload: () => void } {
  const q = useQuery({
    queryKey: queryKeys.org.reportingYear(),
    queryFn: () => orgApi.activeReportingYear(),
    staleTime: ORG_STALE,
  })
  const { refetch } = q
  const reload = useCallback(() => {
    void refetch()
  }, [refetch])
  if (q.isPending) return { kind: 'loading', reload }
  if (q.isError) return { kind: 'error', error: errorMessage(q.error), reload }
  return q.data ? { kind: 'ready', year: q.data, reload } : { kind: 'none', reload }
}
