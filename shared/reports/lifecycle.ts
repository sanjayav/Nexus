/**
 * Report lifecycle — the pure rules (no I/O). The API (`server/reports/lifecycle.ts`)
 * loads facts, calls these, and only then writes; the SPA uses the same
 * functions to explain why an action is unavailable. Gate ids follow the
 * report-domain spec:
 *
 *   Section  未开始 → 撰写中 → 待审阅 → 已退回 / 已定稿
 *     S1  every citation is pinned to an approved value (no 【待审定数据】)
 *     S3  the section has content
 *     S6  no stale citation (source reopened, re-approved or removed)
 *     S7  four-eyes: the finaliser did not edit the section since it was last
 *         finalised and did not submit it
 *
 *   Report  编制中 → 审阅中 (read-through) → 待签批 (frozen candidate vX.Y-rcN)
 *           → 已锁定 (vX.Y) → 已发布
 *     R1  read-through needs every section ≥ 待审阅
 *     R2  freeze needs every section 已定稿 and zero stale citations
 *     R6  read receipts from the report owner and every section owner on the
 *         current content hash
 *     RS  at least one designated signatory, none of them the freezer
 *     L1  every designated signatory signed this candidate's hash
 *     L2  no signer is the freezer
 *     L3  board resolution recorded
 *     L4  the stored snapshot still hashes to the candidate hash, and no cited
 *         source changed since freeze
 *     P1  the version is locked
 *     P2  {freezer, signers, publisher} has at least 2 distinct people
 *     P3  release date (today) is not before the board meeting nor the
 *         annual-report date
 */

export type SectionStatus = 'not_started' | 'drafting' | 'in_review' | 'returned' | 'final'
export type ReportState = 'drafting' | 'in_review' | 'pending_signoff' | 'locked' | 'published'
export type VersionState = 'candidate' | 'withdrawn' | 'locked' | 'published' | 'superseded'

/**
 * Live status of one citation (a number in a section that points at an
 * approved disclosure value).
 *   ok           pinned, and the source is still approved with the same value
 *   unapproved   not pinned: the source has never been approved
 *   available    not pinned, but the source is approved now → accept it
 *   reopened     pinned, but the source is no longer approved
 *   changed      pinned, and the source was re-approved with another value
 *   missing      the source row was deleted or is outside this report's year
 */
export type CitationStatus = 'ok' | 'unapproved' | 'available' | 'reopened' | 'changed' | 'missing'

export const STALE_STATUSES: readonly CitationStatus[] = ['reopened', 'changed', 'missing']
export const isStale = (s: CitationStatus) => STALE_STATUSES.includes(s)

/** Inline content of a section. Values are never stored in the text: a `cite` run points at a citation. */
export type Run = { t: 'text'; text: string } | { t: 'cite'; id: string }
export interface Block {
  id: string
  type: 'p' | 'h'
  runs: Run[]
}
export interface SectionBody {
  v: 1
  blocks: Block[]
}

export const EMPTY_BODY: SectionBody = { v: 1, blocks: [] }

export interface PinnedValue {
  value: string | null
  unit: string | null
  approvedAt: string | null
  approvedBy: string | null
  fingerprint: string | null
}

export interface SourceFacts {
  exists: boolean
  inScope: boolean
  approved: boolean
  /** Fingerprint of the current approved value (null when not approved). */
  fingerprint: string | null
}

export function citationStatus(pinned: Pick<PinnedValue, 'fingerprint'>, source: SourceFacts): CitationStatus {
  if (!source.exists || !source.inScope) return 'missing'
  if (!pinned.fingerprint) return source.approved ? 'available' : 'unapproved'
  if (!source.approved) return 'reopened'
  return source.fingerprint === pinned.fingerprint ? 'ok' : 'changed'
}

export interface GateFailure {
  gate: string
  detail?: Record<string, unknown>
}
export type GateResult = { ok: true } | { ok: false; failures: GateFailure[] }

const result = (failures: GateFailure[]): GateResult => (failures.length === 0 ? { ok: true } : { ok: false, failures })

/** Citation ids referenced in a body, in reading order (duplicates kept once). */
export function citationIds(body: SectionBody): string[] {
  const seen = new Set<string>()
  for (const b of body.blocks) for (const r of b.runs) if (r.t === 'cite') seen.add(r.id)
  return [...seen]
}

/** True when the body has any non-whitespace text or a citation. */
export function hasContent(body: SectionBody): boolean {
  return body.blocks.some((b) => b.runs.some((r) => r.t === 'cite' || r.text.trim().length > 0))
}

export interface CitationFact {
  id: string
  status: CitationStatus
  label: string
}

export interface SectionFacts {
  status: SectionStatus
  body: SectionBody
  citations: CitationFact[]
  editors: string[]
  submittedBy: string | null
}

/** S1 + S3 + S6: what has to hold for a section to leave the author's hands (submit) or be finalised. */
function contentGates(s: SectionFacts): GateFailure[] {
  const failures: GateFailure[] = []
  if (!hasContent(s.body)) failures.push({ gate: 'S3' })
  const unpinned = s.citations.filter((c) => c.status === 'unapproved' || c.status === 'available')
  if (unpinned.length > 0) failures.push({ gate: 'S1', detail: { citations: unpinned.map((c) => c.label) } })
  const stale = s.citations.filter((c) => isStale(c.status))
  if (stale.length > 0) failures.push({ gate: 'S6', detail: { citations: stale.map((c) => c.label) } })
  return failures
}

export function canSubmitSection(s: SectionFacts): GateResult {
  return result(contentGates(s))
}

export function canFinaliseSection(s: SectionFacts, actorId: string): GateResult {
  const failures = contentGates(s)
  if (s.editors.includes(actorId) || s.submittedBy === actorId) failures.push({ gate: 'S7' })
  return result(failures)
}

/** Sections are editable only while the report is being written or read through. */
export function sectionEditable(reportState: ReportState, status: SectionStatus): boolean {
  if (reportState !== 'drafting' && reportState !== 'in_review') return false
  return status === 'not_started' || status === 'drafting' || status === 'returned'
}

export interface ReportFacts {
  state: ReportState
  ownerId: string
  signatoryIds: string[]
  sections: Array<{ id: string; status: SectionStatus; ownerId: string | null; staleCount: number; number: string }>
  contentHash: string
  receipts: Array<{ userId: string; contentHash: string }>
}

export function canStartReadThrough(r: ReportFacts): GateResult {
  const failures: GateFailure[] = []
  if (r.state !== 'drafting') failures.push({ gate: 'state', detail: { state: r.state } })
  const behind = r.sections.filter((s) => s.status !== 'in_review' && s.status !== 'final')
  if (behind.length > 0) failures.push({ gate: 'R1', detail: { sections: behind.map((s) => s.number) } })
  return result(failures)
}

/** People whose read receipt on the current content is needed before freezing (R6). */
export function requiredReaders(r: Pick<ReportFacts, 'ownerId' | 'sections'>): string[] {
  return [...new Set([r.ownerId, ...r.sections.map((s) => s.ownerId).filter((x): x is string => !!x)])]
}

export function canFreeze(r: ReportFacts, actorId: string): GateResult {
  const failures: GateFailure[] = []
  if (r.state !== 'in_review') failures.push({ gate: 'state', detail: { state: r.state } })
  const notFinal = r.sections.filter((s) => s.status !== 'final')
  if (notFinal.length > 0) failures.push({ gate: 'R2', detail: { sections: notFinal.map((s) => s.number) } })
  const stale = r.sections.filter((s) => s.staleCount > 0)
  if (stale.length > 0) failures.push({ gate: 'R2', detail: { stale: stale.map((s) => s.number) } })
  const readers = new Set(r.receipts.filter((x) => x.contentHash === r.contentHash).map((x) => x.userId))
  const missing = requiredReaders(r).filter((u) => !readers.has(u))
  if (missing.length > 0) failures.push({ gate: 'R6', detail: { users: missing } })
  if (r.signatoryIds.length === 0) failures.push({ gate: 'RS', detail: { reason: 'none' } })
  if (r.signatoryIds.includes(actorId)) failures.push({ gate: 'RS', detail: { reason: 'freezer_is_signatory' } })
  return result(failures)
}

export interface VersionFacts {
  state: VersionState
  contentHash: string
  /** sha256(canonicalJson(stored snapshot)), recomputed now. */
  recomputedHash: string
  frozenBy: string
  frozenAt: string
  signatures: Array<{ signerId: string; contentHash: string; voided: boolean }>
  boardMeetingDate: string | null
  staleSources: number
}

export function canSign(v: VersionFacts, signatoryIds: string[], actorId: string, presentedHash: string): GateResult {
  const failures: GateFailure[] = []
  if (v.state !== 'candidate') failures.push({ gate: 'state', detail: { state: v.state } })
  if (!signatoryIds.includes(actorId)) failures.push({ gate: 'signatory' })
  if (actorId === v.frozenBy) failures.push({ gate: 'L2' })
  if (presentedHash !== v.contentHash) failures.push({ gate: 'hash_mismatch' })
  if (v.recomputedHash !== v.contentHash || v.staleSources > 0)
    failures.push({ gate: 'L4', detail: { staleSources: v.staleSources } })
  if (v.signatures.some((s) => s.signerId === actorId && !s.voided)) failures.push({ gate: 'already_signed' })
  return result(failures)
}

/**
 * Today's calendar date (YYYY-MM-DD) where the organisation is. Board dates and
 * release dates are civil dates: a mainland board meeting "today" is today in
 * Asia/Shanghai, not in UTC.
 */
export function civilDate(at: Date | string, timeZone: string): string {
  const d = typeof at === 'string' ? new Date(at) : at
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** CN orgs keep Beijing time; everyone else UTC. */
export const orgTimeZone = (country: string | null | undefined) =>
  (country ?? '').toUpperCase() === 'CN' ? 'Asia/Shanghai' : 'UTC'

export function validateBoardResolution(meetingDate: string, frozenDate: string, today: string): GateResult {
  const failures: GateFailure[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate) || Number.isNaN(Date.parse(meetingDate)))
    failures.push({ gate: 'L3', detail: { reason: 'invalid_date' } })
  else {
    if (meetingDate > today) failures.push({ gate: 'L3', detail: { reason: 'future' } })
    if (meetingDate < frozenDate) failures.push({ gate: 'L3', detail: { reason: 'before_freeze' } })
  }
  return result(failures)
}

export function canLock(v: VersionFacts, signatoryIds: string[]): GateResult {
  const failures: GateFailure[] = []
  if (v.state !== 'candidate') failures.push({ gate: 'state', detail: { state: v.state } })
  const valid = new Set(v.signatures.filter((s) => !s.voided && s.contentHash === v.contentHash).map((s) => s.signerId))
  const missing = signatoryIds.filter((id) => !valid.has(id))
  if (signatoryIds.length === 0 || missing.length > 0) failures.push({ gate: 'L1', detail: { users: missing } })
  if (v.signatures.some((s) => !s.voided && s.signerId === v.frozenBy)) failures.push({ gate: 'L2' })
  if (!v.boardMeetingDate) failures.push({ gate: 'L3', detail: { reason: 'missing' } })
  if (v.recomputedHash !== v.contentHash || v.staleSources > 0)
    failures.push({ gate: 'L4', detail: { staleSources: v.staleSources } })
  return result(failures)
}

export function canPublish(
  v: VersionFacts,
  publisherId: string,
  today: string,
  annualReportDate: string | null,
): GateResult {
  const failures: GateFailure[] = []
  if (v.state !== 'locked') failures.push({ gate: 'P1', detail: { state: v.state } })
  const people = new Set([v.frozenBy, publisherId, ...v.signatures.filter((s) => !s.voided).map((s) => s.signerId)])
  if (people.size < 2) failures.push({ gate: 'P2' })
  if (v.boardMeetingDate && today < v.boardMeetingDate)
    failures.push({ gate: 'P3', detail: { reason: 'before_board', date: v.boardMeetingDate } })
  if (annualReportDate && today < annualReportDate)
    failures.push({ gate: 'P3', detail: { reason: 'before_annual_report', date: annualReportDate } })
  if (v.recomputedHash !== v.contentHash) failures.push({ gate: 'L4' })
  return result(failures)
}

/** `v1.0-rc3` for a candidate, `v1.0` once locked. */
export function versionLabel(major: number, minor: number, rc: number | null): string {
  return rc ? `v${major}.${minor}-rc${rc}` : `v${major}.${minor}`
}

/** Short hash shown next to a signature button (first 12 hex characters). */
export const shortHash = (h: string) => h.slice(0, 12)
