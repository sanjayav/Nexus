/**
 * Reports feature — query keys and hooks over ./api. Report screens read
 * server state only through these hooks (conventions: src/lib/queries/index.ts).
 *
 * Every lifecycle write invalidates the report it touched (detail, list,
 * preview) so the state badge, the outline and the sign-off panel move
 * together; publishing also refreshes the published files.
 */
import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { Block } from '../../../shared/reports/lifecycle'
import { isApiError } from '../../lib/http/client'
import { canonicalJson, sha256HexBrowser } from '../../../shared/reports/canonical'
import { assuranceApi, type AssuranceRequest, type AssuranceRequestInput } from '../../lib/api/assurance'
import { queryKeys } from '../../lib/queries'
import { publicReportsApi, reportsApi, type VerifyResult } from './api'

export const reportKeys = {
  all: ['reports'] as const,
  list: () => ['reports', 'list'] as const,
  artifacts: () => ['reports', 'artifacts'] as const,
  people: () => ['reports', 'people'] as const,
  detail: (id: string) => ['reports', 'detail', id] as const,
  sources: (id: string, sectionKey: string | null) => ['reports', 'sources', id, sectionKey] as const,
  preview: (id: string) => ['reports', 'preview', id] as const,
  version: (id: string, versionId: string) => ['reports', 'version', id, versionId] as const,
}

export const publicReportKeys = {
  verify: (token: string) => ['public-report', 'verify', token] as const,
  /** `attempt` changes with each password submission; the password itself never enters the key. */
  report: (token: string, attempt: number) => ['public-report', 'report', token, attempt] as const,
  browserHash: (expected: string | null) => ['public-report', 'browser-hash', expected] as const,
}

// ── Reads ───────────────────────────────────────────────────────────────────

export function useReportList() {
  return useQuery({ queryKey: reportKeys.list(), queryFn: () => reportsApi.list() })
}

export function usePublishedArtifacts() {
  return useQuery({ queryKey: reportKeys.artifacts(), queryFn: () => reportsApi.artifacts() })
}

/** People who can own, author, review or sign (only for those who see drafts). */
export function useReportPeople(enabled = true) {
  return useQuery({ queryKey: reportKeys.people(), queryFn: () => reportsApi.people(), enabled, staleTime: 5 * 60_000 })
}

export function useReportDetail(id: string) {
  return useQuery({ queryKey: reportKeys.detail(id), queryFn: () => reportsApi.detail(id), enabled: id !== '' })
}

/** Values the open section may cite; keeps the previous list on screen while switching sections. */
export function useReportSources(id: string, sectionKey: string | null) {
  return useQuery({
    queryKey: reportKeys.sources(id, sectionKey),
    queryFn: () => reportsApi.sources(id, sectionKey ?? undefined),
    placeholderData: keepPreviousData,
  })
}

export function useReportPreview(id: string, enabled = true) {
  return useQuery({ queryKey: reportKeys.preview(id), queryFn: () => reportsApi.preview(id), enabled })
}

export function useReportVersion(id: string, versionId: string | null) {
  return useQuery({
    queryKey: reportKeys.version(id, versionId ?? ''),
    queryFn: () => reportsApi.version(id, versionId ?? ''),
    enabled: versionId !== null,
    staleTime: Infinity,
  })
}

/** Assurance engagements of the organisation. Needs reports.publish; a 403 reads as "none". */
export function useAssuranceRequests() {
  return useQuery({
    queryKey: queryKeys.assurance.list(),
    queryFn: async (): Promise<AssuranceRequest[] | null> => {
      try {
        return await assuranceApi.list()
      } catch (e) {
        if (isApiError(e) && e.status === 403) return null
        throw e
      }
    },
  })
}

// ── Writes ──────────────────────────────────────────────────────────────────

function invalidateReport(qc: QueryClient, id: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: reportKeys.detail(id) }),
    qc.invalidateQueries({ queryKey: reportKeys.list() }),
    qc.invalidateQueries({ queryKey: reportKeys.preview(id) }),
  ])
}

export function useCreateReport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: reportsApi.create,
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.list() }),
  })
}

/** Section-level writes of one report (assignment, workflow, citations, edit lease, save). */
export function useSectionMutations(reportId: string) {
  const qc = useQueryClient()
  const after = { onSuccess: () => invalidateReport(qc, reportId) }
  return {
    assign: useMutation({ mutationFn: reportsApi.assignSection, ...after }),
    submit: useMutation({ mutationFn: reportsApi.submitSection, ...after }),
    finalise: useMutation({ mutationFn: reportsApi.finaliseSection, ...after }),
    returnTo: useMutation({
      mutationFn: (v: { sectionId: string; note: string }) => reportsApi.returnSection(v.sectionId, v.note),
      ...after,
    }),
    reopen: useMutation({
      mutationFn: (v: { sectionId: string; reason: string }) => reportsApi.reopenSection(v.sectionId, v.reason),
      ...after,
    }),
    accept: useMutation({ mutationFn: reportsApi.acceptValue, ...after }),
  }
}

/**
 * The section editor's server calls: the edit lease (one author at a time)
 * and revision-checked saves. Callers await them imperatively (autosave,
 * heartbeat), so these are plain async functions that refresh the report.
 */
export function useSectionEditing(reportId: string) {
  const qc = useQueryClient()
  const [api] = useState(() => ({
    acquire: (sectionId: string) => reportsApi.acquireLock(sectionId),
    release: async (sectionId: string) => {
      await reportsApi.releaseLock(sectionId)
      await invalidateReport(qc, reportId)
    },
    save: async (input: {
      section_id: string
      base_revision: number
      blocks: Block[]
      new_citations: Array<{ id: string; assignment_id: string }>
    }) => {
      const out = await reportsApi.saveSection(input)
      void invalidateReport(qc, reportId)
      return out
    },
    refresh: () => invalidateReport(qc, reportId),
  }))
  return api
}

/** Report-level lifecycle: read-through → freeze → sign → board → lock → publish (and withdraw). */
export function useLifecycleMutations(reportId: string) {
  const qc = useQueryClient()
  const after = { onSuccess: () => invalidateReport(qc, reportId) }
  return {
    startReadThrough: useMutation({ mutationFn: () => reportsApi.startReadThrough(reportId), ...after }),
    markRead: useMutation({
      mutationFn: (readingHash: string) => reportsApi.markRead(reportId, readingHash),
      ...after,
    }),
    freeze: useMutation({ mutationFn: () => reportsApi.freeze(reportId), ...after }),
    withdraw: useMutation({ mutationFn: (reason: string) => reportsApi.withdraw(reportId, reason), ...after }),
    sign: useMutation({
      mutationFn: (v: { versionId: string; contentHash: string; comment: string }) =>
        reportsApi.sign(reportId, v.versionId, v.contentHash, v.comment),
      ...after,
    }),
    recordResolution: useMutation({
      mutationFn: (v: { versionId: string; meetingDate: string; resolutionNo: string; session: string | null }) =>
        reportsApi.recordResolution({
          id: reportId,
          version_id: v.versionId,
          meeting_date: v.meetingDate,
          resolution_no: v.resolutionNo,
          session: v.session,
        }),
      ...after,
    }),
    lock: useMutation({ mutationFn: () => reportsApi.lock(reportId), ...after }),
    publish: useMutation({
      mutationFn: () => reportsApi.publish(reportId),
      onSuccess: () =>
        Promise.all([invalidateReport(qc, reportId), qc.invalidateQueries({ queryKey: reportKeys.artifacts() })]),
    }),
  }
}

export function useCreateShareLink() {
  return useMutation({ mutationFn: reportsApi.createShareLink })
}

export function useAssuranceMutations() {
  const qc = useQueryClient()
  const after = { onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.assurance.all }) }
  return {
    request: useMutation({ mutationFn: (input: AssuranceRequestInput) => assuranceApi.request(input), ...after }),
    withdraw: useMutation({ mutationFn: assuranceApi.withdraw, ...after }),
    /** The one-time upload link; `rotate` issues a new token and invalidates the old one. */
    link: useMutation({
      mutationFn: (v: { id: string; rotate: boolean }) =>
        v.rotate ? assuranceApi.rotateUploadToken(v.id) : assuranceApi.uploadLink(v.id),
    }),
  }
}

// ── Public (no session) ─────────────────────────────────────────────────────

export function useVerification(token: string) {
  return useQuery({
    queryKey: publicReportKeys.verify(token),
    queryFn: () => publicReportsApi.verify(token),
    staleTime: Infinity,
  })
}

export function usePublicReport(token: string, password: string, attempt: number) {
  return useQuery({
    queryKey: publicReportKeys.report(token, attempt),
    queryFn: () => publicReportsApi.publicReport(token, password || undefined),
    staleTime: Infinity,
  })
}

/**
 * The verify page's independent check: recompute SHA-256(canonicalJson(content))
 * in the reader's own browser and compare it with the signed content hash.
 * 'none' when the record carries no frozen content (legacy files).
 */
export function useBrowserRecompute(v: VerifyResult | undefined) {
  const content = v?.content ?? null
  const expected = v?.report?.contentHash ?? null
  return useQuery({
    queryKey: publicReportKeys.browserHash(expected),
    enabled: v !== undefined,
    staleTime: Infinity,
    queryFn: async (): Promise<'match' | 'mismatch' | 'none'> => {
      if (content == null || expected == null) return 'none'
      return (await sha256HexBrowser(canonicalJson(content))) === expected ? 'match' : 'mismatch'
    },
  })
}
