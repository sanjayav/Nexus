/**
 * Client for /api/reports (the report lifecycle). Errors keep the server's
 * `code` and gate `failures` so screens can name every blocker.
 */
import { currentLanguageTag } from '../../lib/api'
import type { GateFailure, GateResult, ReportState, SectionBody, SectionStatus, VersionState, CitationStatus, Block } from '../../../shared/reports/lifecycle'

export class ReportApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly failures: GateFailure[] = []) {
    super(message)
    this.name = 'ReportApiError'
  }
}

const token = () => { try { return localStorage.getItem('aeiforo_token') } catch { return null } }

async function call<T>(init: { method?: 'GET' | 'POST'; query?: Record<string, string>; body?: unknown }): Promise<T> {
  const qs = init.query ? `?${new URLSearchParams(init.query).toString()}` : ''
  const t = token()
  const res = await fetch(`/api/reports${qs}`, {
    method: init.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': currentLanguageTag(),
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  if (!res.ok) {
    const b = await res.json().catch(() => ({})) as { error?: string; code?: string; failures?: GateFailure[] }
    throw new ReportApiError(res.status, b.code ?? 'error', b.error ?? `HTTP ${res.status}`, b.failures ?? [])
  }
  return res.json() as Promise<T>
}

const post = <T = { ok: true }>(body: Record<string, unknown>) => call<T>({ method: 'POST', body })

async function download(query: Record<string, string>, fallbackName: string, path = '/api/reports'): Promise<void> {
  const t = token()
  const res = await fetch(`${path}?${new URLSearchParams(query).toString()}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} })
  if (!res.ok) {
    const b = await res.json().catch(() => ({})) as { error?: string; code?: string }
    throw new ReportApiError(res.status, b.code ?? 'error', b.error ?? `HTTP ${res.status}`)
  }
  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') ?? ''
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  const name = utf8 ? decodeURIComponent(utf8[1]) : fallbackName
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// ─── DTOs ─────────────────────────────────────────────────────────────────

export interface ReportSummary {
  id: string; title: string; state: ReportState; periodId: string; frameworkId: string; language: 'zh' | 'en'; year: number
  ownerId: string; ownerName: string | null; updatedAt: string; nextDue: string | null
  sections: { total: number; final: number; inReview: number; mine: number; stale: number }
  currentVersion: { id: string; state: VersionState; label: string; contentHash: string } | null
  isSignatory: boolean; awaitingMySignature: boolean
}

export interface ReportList {
  reports: ReportSummary[]
  periods: Array<{ id: string; year: number; framework_id: string; label: string; status: string; has_report: boolean }>
  template: 'cn-sse' | 'gri'
  outline: Array<{ key: string; number: string; chapter: { zh: string; en: string }; title: { zh: string; en: string }; mandatory: boolean }>
  can: { create: boolean }
}

export interface Person { id: string; name: string; email: string; canAuthor: boolean; canReview: boolean; canOwn: boolean; canSign: boolean }

export interface SectionDto {
  id: string; key: string; number: string; chapter: string; title: string; mandatory: boolean
  ownerId: string | null; ownerName: string | null; reviewerId: string | null; reviewerName: string | null; dueDate: string | null
  status: SectionStatus; stale: boolean; revision: number; returnNote: string | null
  submittedBy: string | null; finalisedByName: string | null; finalisedAt: string | null
  body: SectionBody | null
  lock: { userId: string; userName: string | null; until: string } | null
  citations: { total: number; pending: number; stale: number }
  can: { edit: boolean; submit: boolean; review: boolean; reopen: boolean; assign: boolean; accept: boolean }
  gates: { submit: GateResult; finalise: GateResult }
}

export interface CitationDto {
  id: string; sectionId: string; assignmentId: string | null; label: string; code: string | null
  value: string | null; unit: string | null; approvedAt: string | null; approvedByName: string | null; approvalId: string | null
  status: CitationStatus
  current: { value: string | null; unit: string | null; approvalId: string | null; approvedAt: string | null; approvedByName: string | null } | null
}

export interface SignatureDto { signerId: string; signerName: string | null; signedAt: string; voided: boolean; contentHash: string }

export interface VersionDto {
  id: string; label: string; candidateLabel: string; state: VersionState; contentHash: string
  frozenAt: string; frozenBy: string; frozenByName: string | null; withdrawnAt: string | null; withdrawReason: string | null
  board: { meetingDate: string; resolutionNo: string; session: string | null } | null
  lockedAt: string | null; publishedAt: string | null
  signatures: SignatureDto[]
}

export interface ReportDetail {
  report: {
    id: string; title: string; state: ReportState; language: 'zh' | 'en'; template: 'cn-sse' | 'gri'; frameworkId: string
    periodId: string; year: number; ownerId: string; ownerName: string | null
    signatories: Array<{ id: string; name: string | null }>; annualReportDate: string | null
    revision: number; createdAt: string; updatedAt: string
  }
  me: { id: string; canManage: boolean; canSeeDrafts: boolean; isSignatory: boolean; canPublish: boolean }
  sections: SectionDto[]
  citations: CitationDto[]
  versions: VersionDto[]
  gates: {
    readingHash: string
    requiredReaders: Array<{ id: string; name: string | null; read: boolean }>
    iHaveRead: boolean
    readThrough: GateResult; freeze: GateResult
    sign: GateResult | null; lock: GateResult | null; publish: GateResult | null
    hashIntact: boolean | null
    today: string
  }
  artifact: { id: string; verificationToken: string; pdfSha256: string; publishedAt: string } | null
}

export interface SourceDto {
  assignmentId: string; frameworkId: string; code: string; lineItem: string; lineItemZh: string | null; entityName: string | null
  status: string; unit: string | null; value: string | null; approved: boolean; approvalId: string | null
  approvedAt: string | null; approvedByName: string | null; suggested: boolean
}

export interface ContentDto {
  report: { id: string; title: string; language: 'zh' | 'en' }
  organisation: { name: string; legalName: string | null }
  period: { year: number; startDate: string | null; endDate: string | null }
  sections: Array<{ id: string; number: string; chapter: string; title: string; owner: { name: string | null }; body: SectionBody }>
  citations: Array<{ id: string; sectionId: string; label: string; code: string | null; value: string | null; unit: string | null; approvedAt: string | null; approvedBy: { name: string | null } }>
}

export interface ArtifactDto {
  id: string; report_id: string | null; report_version_id: string | null; framework_id: string; version: number
  pdf_sha256: string; pdf_size: number; content_sha256: string | null; verification_token: string; published_at: string
  anchored_at: string | null; locale: string | null; label: string | null; published_by_name: string | null
  period_year: number | null; report_title: string | null
}

// ─── Calls ────────────────────────────────────────────────────────────────

export const reportsApi = {
  list: () => call<ReportList>({ query: { view: 'list' } }),
  detail: (id: string) => call<ReportDetail>({ query: { view: 'detail', id } }),
  people: () => call<Person[]>({ query: { view: 'people' } }),
  sources: (id: string, sectionKey?: string) => call<SourceDto[]>({ query: { view: 'sources', id, ...(sectionKey ? { section_key: sectionKey } : {}) } }),
  preview: (id: string) => call<{ content: ContentDto; readingHash: string }>({ query: { view: 'preview', id } }),
  version: (id: string, versionId: string) => call<{ id: string; label: string; state: VersionState; contentHash: string; recomputedHash: string; content: ContentDto }>({ query: { view: 'version', id, version_id: versionId } }),
  artifacts: () => call<ArtifactDto[]>({ query: { view: 'artifacts' } }),
  history: (id: string) => call<Array<{ id: string; action: string; details: Record<string, unknown>; created_at: string; actor_name: string | null }>>({ query: { view: 'history', id } }),

  create: (input: { period_id: string; owner_id?: string; signatory_ids?: string[]; section_keys?: string[]; annual_report_date?: string | null }) =>
    post<{ id: string }>({ action: 'create', ...input }),
  updateSettings: (input: { id: string; owner_id?: string; signatory_ids?: string[]; annual_report_date?: string | null }) => post({ action: 'update-settings', ...input }),
  assignSection: (input: { section_id: string; owner_id: string | null; reviewer_id: string | null; due_date: string | null }) => post({ action: 'assign-section', ...input }),
  acquireLock: (sectionId: string) => post<{ lockedUntil: string }>({ action: 'acquire-lock', section_id: sectionId }),
  releaseLock: (sectionId: string) => post({ action: 'release-lock', section_id: sectionId }),
  saveSection: (input: { section_id: string; base_revision: number; blocks: Block[]; new_citations: Array<{ id: string; assignment_id: string }> }) =>
    post<{ revision: number }>({ action: 'save-section', ...input }),
  acceptValue: (citationId: string) => post({ action: 'accept-value', citation_id: citationId }),
  submitSection: (sectionId: string) => post({ action: 'submit-section', section_id: sectionId }),
  returnSection: (sectionId: string, note: string) => post({ action: 'return-section', section_id: sectionId, note }),
  finaliseSection: (sectionId: string) => post({ action: 'finalise-section', section_id: sectionId }),
  reopenSection: (sectionId: string, reason: string) => post({ action: 'reopen-section', section_id: sectionId, reason }),
  startReadThrough: (id: string) => post({ action: 'start-read-through', id }),
  returnToDrafting: (id: string, note: string) => post({ action: 'return-to-drafting', id, note }),
  markRead: (id: string, readingHash: string) => post({ action: 'mark-read', id, reading_hash: readingHash }),
  freeze: (id: string) => post<{ versionId: string; label: string; contentHash: string }>({ action: 'freeze', id }),
  withdraw: (id: string, reason: string) => post({ action: 'withdraw', id, reason }),
  sign: (id: string, versionId: string, contentHash: string, comment?: string) => post({ action: 'sign', id, version_id: versionId, content_hash: contentHash, comment: comment || null }),
  recordResolution: (input: { id: string; version_id: string; meeting_date: string; resolution_no: string; session?: string | null }) => post({ action: 'record-resolution', ...input }),
  lock: (id: string) => post<{ label: string }>({ action: 'lock', id }),
  publish: (id: string) => post<{ artifactId: string; label: string; verificationToken: string; verifyUrl: string; pdfSha256: string; contentHash: string; anchored: boolean }>({ action: 'publish', id, base_url: window.location.origin }),
  createShareLink: (input: { artifact_id: string; expires_in_days?: number; password?: string }) =>
    post<{ id: string; token: string; url: string; expires_at: string | null }>({ action: 'create-share-link', ...input }),
  revokeShareLink: (id: string) => post({ action: 'revoke-share-link', id }),

  downloadVersionPdf: (id: string, versionId: string) => download({ view: 'version-pdf', id, version_id: versionId }, 'report.pdf'),
  downloadArtifactPdf: (artifactId: string) => download({ view: 'artifact-pdf', id: artifactId }, 'report.pdf'),
  downloadArtifactDocx: (artifactId: string) => download({ view: 'artifact-docx', id: artifactId }, 'report.docx'),
  downloadArtifactIxbrl: async (artifactId: string) => {
    const t = token()
    const res = await fetch(`/api/reports/${encodeURIComponent(artifactId)}/ixbrl`, { headers: t ? { Authorization: `Bearer ${t}` } : {} })
    if (!res.ok) throw new ReportApiError(res.status, 'error', `HTTP ${res.status}`)
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'report.xhtml'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  },
}

/** Public endpoints (no session). */
export const publicReportsApi = {
  verify: async (token: string) => {
    const res = await fetch(`/api/reports?view=verify&token=${encodeURIComponent(token)}`)
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new ReportApiError(res.status, (body as { code?: string }).code ?? 'error', (body as { error?: string }).error ?? `HTTP ${res.status}`)
    return body as VerifyResult
  },
  publicReport: async (token: string, password?: string) => {
    const res = await fetch(`/api/reports?view=public&token=${encodeURIComponent(token)}`, { headers: password ? { 'x-share-password': password } : {} })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new ReportApiError(res.status, (body as { code?: string }).code ?? 'error', (body as { error?: string }).error ?? `HTTP ${res.status}`)
    return body as PublicReportResult
  },
}

export interface VerifyResult {
  verified: boolean
  checks: Array<{ key: 'pdf' | 'content' | 'signatures' | 'board'; ok: boolean }>
  organisation: string; market: 'cn' | 'global'; framework: string; year: number | null; locale: string | null
  published: { at: string; by: string | null; version: number }
  pdf: { sha256: string; size: number }
  anchor: { tipHash: string; calendar: string | null; anchoredAt: string | null } | null
  report: {
    title: string; label: string; candidateLabel: string; state: VersionState; contentHash: string; recomputedHash: string; frozenAt: string
    board: { meetingDate: string; resolutionNo: string | null; session: string | null } | null
    signatures: Array<{ name: string | null; signedAt: string; contentHash: string }>
  } | null
  content: unknown | null
}

export interface PublicReportResult {
  ok: true
  passwordProtected: boolean
  market: 'cn' | 'global'
  report: {
    organisation: string; title: string | null; period: { year?: number; label?: string } | null; locale: string | null
    publishedAt: string; publishedBy: string | null; verificationToken: string; pdfSha256: string; contentHash: string | null
    snapshotAvailable: boolean
    sections: Array<{ number: string; chapter: string; title: string; paragraphs: Array<{ type: 'p' | 'h'; text: string }> }> | null
    metrics: Array<{ gri_code: string; line_item: string; section: string; unit: string | null; value: number; display?: string }>
    narratives: Array<{ gri_code: string; line_item: string; body: string }>
    signoff: { versionLabel: string; contentHash: string; signatures: Array<{ name: string; signedAt: string }>; board: { meetingDate: string; resolutionNo: string } | null } | null
  }
}
