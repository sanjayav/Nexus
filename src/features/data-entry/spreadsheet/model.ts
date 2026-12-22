/**
 * Spreadsheet rules as pure functions: filtering, what a typed cell means,
 * which status moves a row offers, bulk eligibility, progress figures and
 * the CSV export. The page and hooks only wire these to state.
 */
import { itemLabel } from '../../../lib/itemLabel'
import { isFormula, stampToday, type AssignmentRow } from '../../../lib/formulas'
import { parseNumeric } from '../../../components/value-entry/persist'
import type { AssignmentStatus, QuestionAssignment } from '../api'

export const STATUS_ORDER: readonly AssignmentStatus[] = [
  'not_started',
  'in_progress',
  'submitted',
  'reviewed',
  'approved',
  'rejected',
]

export interface SheetFilters {
  search: string
  status: 'all' | AssignmentStatus
  framework: string
  entity: string
}

export function clearedFilters(): SheetFilters {
  return { search: '', status: 'all', framework: 'all', entity: 'all' }
}

/**
 * The framework the grid opens on: the shell's active framework when the
 * caller has rows in it, otherwise every framework (never an empty grid by default).
 */
export function initialFramework(rows: readonly QuestionAssignment[], activeFrameworkId: string): string {
  return rows.some((r) => r.framework_id === activeFrameworkId) ? activeFrameworkId : 'all'
}

export function filterRows(
  rows: readonly QuestionAssignment[],
  f: SheetFilters,
  language: string,
): QuestionAssignment[] {
  const q = f.search.trim().toLowerCase()
  return rows.filter((a) => {
    if (f.framework !== 'all' && a.framework_id !== f.framework) return false
    if (f.status !== 'all' && a.status !== f.status) return false
    if (f.entity !== 'all' && a.entityId !== f.entity) return false
    if (!q) return true
    return (
      a.gri_code.toLowerCase().includes(q) ||
      a.line_item.toLowerCase().includes(q) ||
      itemLabel(a, language).toLowerCase().includes(q)
    )
  })
}

/** What the user typed into a value cell. */
export type CellInput =
  | { kind: 'clear' }
  | { kind: 'formula'; formula: string }
  | { kind: 'number'; value: number }
  | { kind: 'invalid'; text: string }

/**
 * Empty clears the cell; `=…` is a formula (TODAY() frozen to the save date
 * so a tab reopened tomorrow does not shift); anything else must be a number
 * (full-width digits, thousands separators and Chinese punctuation accepted).
 */
export function parseCellInput(raw: string, today: Date = new Date()): CellInput {
  const text = raw.trim()
  if (text === '') return { kind: 'clear' }
  if (isFormula(text)) return { kind: 'formula', formula: stampToday(text, today) }
  const parsed = parseNumeric(text)
  if (!parsed.ok) return { kind: 'invalid', text }
  return parsed.value === null ? { kind: 'clear' } : { kind: 'number', value: parsed.value }
}

/** The text a cell shows in its editor: the formula, else the stored number. */
export function rawCellText(a: Pick<QuestionAssignment, 'formula' | 'value'>): string {
  if (a.formula) return a.formula
  return a.value == null ? '' : String(a.value)
}

/** One status move offered from the row's status pill. */
export interface StatusMove {
  to: AssignmentStatus
  /** i18n key of the action verb ("Submit for review", "Withdraw"…). */
  action: string
}

/**
 * The moves the grid offers for a row — only what the server will accept
 * for this caller (it reports canEdit / canReview / canApprove per row).
 * Sending back needs a written reason, so it lives in the review queue, not here.
 */
export function statusMoves(a: QuestionAssignment): StatusMove[] {
  const edit = a.canEdit === true
  switch (a.status) {
    case 'not_started':
    case 'rejected':
      return edit ? [{ to: 'in_progress', action: 'dataEntry.sheet.move.start' }] : []
    case 'in_progress':
      return edit ? [{ to: 'submitted', action: 'dataEntry.sheet.move.submit' }] : []
    case 'submitted': {
      const moves: StatusMove[] = []
      if (a.canReview) moves.push({ to: 'reviewed', action: 'dataEntry.sheet.move.review' })
      if (a.canApprove) moves.push({ to: 'approved', action: 'dataEntry.sheet.move.approve' })
      // The grid lists the caller's own assignments, and an assignee may withdraw a submission.
      moves.push({ to: 'in_progress', action: 'dataEntry.sheet.move.withdraw' })
      return moves
    }
    case 'reviewed':
      return a.canApprove ? [{ to: 'approved', action: 'dataEntry.sheet.move.approve' }] : []
    case 'approved':
      return []
  }
}

/** Numeric rows are typed in the grid; narrative, table and file answers open the entry page. */
export function isNumericRow(a: Pick<QuestionAssignment, 'response_type'>): boolean {
  return a.response_type === undefined || a.response_type === 'numeric'
}

/** True when the row's value can be typed into here (numeric, and the server's canEdit). */
export function isEditable(a: QuestionAssignment): boolean {
  return a.canEdit === true && isNumericRow(a)
}

export type BulkKind = 'submit' | 'approve'

/** Selected rows a bulk action would actually move. */
export function bulkEligible(
  rows: readonly QuestionAssignment[],
  selected: ReadonlySet<string>,
  kind: BulkKind,
): QuestionAssignment[] {
  return rows.filter((a) => {
    if (!selected.has(a.id)) return false
    if (kind === 'submit')
      return (
        (a.status === 'in_progress' || a.status === 'not_started') &&
        a.canEdit === true &&
        (isNumericRow(a) ? a.value != null : Boolean(a.narrative_body?.trim()))
      )
    return (a.status === 'submitted' || a.status === 'reviewed') && a.canApprove === true
  })
}

export const BULK_TARGET: Record<BulkKind, AssignmentStatus> = { submit: 'submitted', approve: 'approved' }

export interface SheetProgress {
  total: number
  /** Rows with a value entered (any status). */
  filled: number
  /** Rows still with the contributor (not started, in progress, sent back). */
  open: number
  inReview: number
  approved: number
  sentBack: number
}

export function sheetProgress(rows: readonly QuestionAssignment[]): SheetProgress {
  const p: SheetProgress = { total: rows.length, filled: 0, open: 0, inReview: 0, approved: 0, sentBack: 0 }
  for (const a of rows) {
    if (a.value != null) p.filled += 1
    if (a.status === 'submitted' || a.status === 'reviewed') p.inReview += 1
    else if (a.status === 'approved') p.approved += 1
    else p.open += 1
    if (a.status === 'rejected') p.sentBack += 1
  }
  return p
}

/** The engine's view of the visible rows (row i of the grid = engine row i). */
export function toEngineRows(rows: readonly QuestionAssignment[]): AssignmentRow[] {
  return rows.map((a) => ({
    id: a.id,
    code: a.gri_code,
    lineItem: a.line_item,
    unit: a.unit ?? null,
    value: a.value ?? null,
    status: a.status,
    assignee: a.assigneeName,
    formula: a.formula ?? null,
  }))
}

/** Changes only when a row's identity, order, value or formula changes. */
export function engineSignature(rows: readonly QuestionAssignment[]): string {
  return rows.map((a) => `${a.id}:${a.value ?? ''}:${a.formula ?? ''}`).join('|')
}

export const CSV_HEADER = [
  'gri_code',
  'line_item',
  'unit',
  'value',
  'formula',
  'status',
  'assignee',
  'entity',
  'last_updated',
] as const

export function csvRows(rows: readonly QuestionAssignment[], entityName: (id: string) => string): unknown[][] {
  return [
    [...CSV_HEADER],
    ...rows.map((r) => [
      r.gri_code,
      r.line_item,
      r.unit ?? '',
      r.value ?? '',
      r.formula ?? '',
      r.status,
      r.assigneeName,
      entityName(r.entityId),
      r.last_updated ?? '',
    ]),
  ]
}
