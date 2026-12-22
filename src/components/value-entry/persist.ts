/**
 * Entry pipeline — the ONE way a contributor's value is saved and submitted,
 * shared by every entry surface (My Tasks panel, /data/entry/:id,
 * disclosure-editor cells and side rail, the spreadsheet).
 *
 * The assignment (question_assignments) is the only record: drafts autosave
 * into it, evidence files hang off it, and submit moves it to review. Every
 * data write carries the version the user edited (orgStore), so a stale tab
 * gets a 409 instead of overwriting a colleague. Without an assignment there
 * is nothing to write to — the surface shows "not assigned to you".
 */
import type { QuestionAssignment } from '../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../lib/api/collection'

export type EntryMode = 'Manual' | 'Calculator'
export type AssignmentPatch = Partial<QuestionAssignment>
export type PatchAssignment = (patch: AssignmentPatch) => Promise<unknown> | void

/** Statuses in which the contributor can no longer edit. */
export const LOCKED_STATUSES: ReadonlyArray<QuestionAssignment['status']> = ['submitted', 'reviewed', 'approved']
export const isLockedStatus = (s?: QuestionAssignment['status'] | null) => !!s && LOCKED_STATUSES.includes(s)

/** Narrative answers need at least this many characters before submit. */
export const NARRATIVE_MIN = 80

/** Evidence limits (mirrors the server). */
export const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024
export const EVIDENCE_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'image/png',
  'image/jpeg',
]
export const EVIDENCE_ACCEPT = '.pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,' + EVIDENCE_TYPES.join(',')

/* ── Parsing / validation ─────────────────────────────────────────────── */

/**
 * Parse a typed number. Accepts thousands separators and the full-width
 * digits/punctuation a Chinese IME produces (１２３．５, 1，234).
 */
export function parseNumeric(raw: string): { ok: true; value: number | null } | { ok: false } {
  const normalised = raw
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
    .replace(/[．。]/g, '.')
    .replace(/[－−–]/g, '-')
    .replace(/[,，\s']/g, '')
    .trim()
  if (normalised === '') return { ok: true, value: null }
  if (!/^-?\d*\.?\d+(e-?\d+)?$/i.test(normalised) && !/^-?\d+\.$/.test(normalised)) return { ok: false }
  const n = Number(normalised)
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false }
}

export type EvidenceProblem = { kind: 'type'; type: string } | { kind: 'size'; mb: string }

export function checkEvidenceFile(file: File): EvidenceProblem | null {
  if (file.type && !EVIDENCE_TYPES.includes(file.type)) return { kind: 'type', type: file.type }
  if (file.size > EVIDENCE_MAX_BYTES) return { kind: 'size', mb: (file.size / 1024 / 1024).toFixed(1) }
  return null
}

/* ── Writes ───────────────────────────────────────────────────────────── */

/** Contributor status after an edit: a fresh or sent-back item becomes "in progress". */
export function draftStatus(current?: QuestionAssignment['status'] | null): QuestionAssignment['status'] {
  return current === 'not_started' || current === 'rejected' || !current ? 'in_progress' : current
}

/** Draft save: patch the assignment (idempotent, cheap — safe to autosave). */
export async function persistDraft(args: {
  question: NexusQuestionnaireItem
  assignment: QuestionAssignment
  patchAssignment: PatchAssignment
  fields: AssignmentPatch
  mode: EntryMode
}): Promise<void> {
  const { question, assignment, patchAssignment, fields, mode } = args
  await patchAssignment({
    ...fields,
    unit: fields.value !== undefined ? (question.unit ?? null) : fields.unit,
    used_mode: mode,
    status: draftStatus(assignment.status),
  })
}

/**
 * Human label for an evidence id recorded on an assignment. Legacy ids look
 * like `ev_<ts>_<filename>` or `connector:<name>:<ts>`; real ones are UUIDs.
 */
export function recordedEvidenceLabel(id: string): { name: string; connector: boolean } {
  if (id.startsWith('connector:')) return { name: id.split(':')[1] ?? id, connector: true }
  const legacy = /^ev_[^_]+_(.+)$/.exec(id)
  if (legacy) return { name: legacy[1], connector: false }
  return { name: id.length > 14 ? `${id.slice(0, 8)}…` : id, connector: false }
}
