/**
 * Pure display logic for the assurance pages: how a raw ledger record, audit
 * event or approval is named, toned and filtered. No React, no fetching.
 */
import type { PillTone } from '../../ui'
import type { ApprovedValue, NexusQuestionnaireItem } from '../../lib/api/collection'
import type { ApiBlockchainRecord, AuditExplorerEntry } from './api'

// ── Ledger ────────────────────────────────────────────────────────────────────

/** Event kinds the ledger writes (server/ledger + seeds), normalised to i18n keys. */
export const EVENT_KINDS = [
  'submitted',
  'approved',
  'verified',
  'anchored',
  'corrected',
  'reportGenerated',
  'reportFrozen',
  'reportLocked',
  'reportSigned',
  'reportWithdrawn',
  'recorded',
] as const
export type EventKind = (typeof EVENT_KINDS)[number]

const EVENT_ALIASES: Record<string, EventKind> = {
  submitted: 'submitted',
  approved: 'approved',
  verified: 'verified',
  confirmed: 'verified',
  anchored: 'anchored',
  corrected: 'corrected',
  restated: 'corrected',
  report_generated: 'reportGenerated',
  report_frozen: 'reportFrozen',
  report_locked: 'reportLocked',
  report_signed: 'reportSigned',
  report_withdrawn: 'reportWithdrawn',
}

export function eventKind(raw: string | null | undefined): EventKind {
  const key = (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  return EVENT_ALIASES[key] ?? 'recorded'
}

export function eventTone(kind: EventKind): PillTone {
  switch (kind) {
    case 'approved':
    case 'verified':
    case 'reportSigned':
      return 'success'
    case 'anchored':
      return 'brand'
    case 'submitted':
      return 'info'
    case 'corrected':
    case 'reportWithdrawn':
      return 'warning'
    case 'reportGenerated':
    case 'reportFrozen':
    case 'reportLocked':
    case 'recorded':
      return 'neutral'
  }
}

export type RecordState = ApiBlockchainRecord['status']

export function recordTone(status: RecordState): PillTone {
  if (status === 'anchored') return 'brand'
  if (status === 'confirmed') return 'success'
  return 'warning'
}

export interface LedgerRow {
  id: string
  block: number
  at: string
  kind: EventKind
  recordType: string
  facility: string | null
  dataPoint: string | null
  actor: string | null
  approver: string | null
  verifierDid: string | null
  dataHash: string
  previousHash: string | null
  txHash: string
  referenceId: string | null
  status: RecordState
  metadata: Record<string, unknown>
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)

export function toLedgerRow(r: ApiBlockchainRecord): LedgerRow {
  const m = r.metadata ?? {}
  return {
    id: r.id,
    block: r.block_number,
    at: r.created_at,
    kind: eventKind(r.event_type),
    recordType: r.record_type,
    facility: str(r.facility_name),
    dataPoint: str(m.dataPoint) ?? str(m.gri_code),
    actor: str(m.submitter) ?? str(m.actor) ?? str(m.signed_by) ?? str(m.requester),
    approver: str(m.approver),
    verifierDid: str(r.verifier_did),
    dataHash: r.data_hash,
    previousHash: r.previous_hash,
    txHash: r.transaction_hash,
    referenceId: r.reference_id,
    status: r.status,
    metadata: m,
  }
}

export interface LedgerFilters {
  query: string
  kind: EventKind | 'all'
  facility: string
}

export function filterLedger(rows: LedgerRow[], f: LedgerFilters): LedgerRow[] {
  const q = f.query.trim().toLowerCase()
  return rows.filter((r) => {
    if (f.kind !== 'all' && r.kind !== f.kind) return false
    if (f.facility && r.facility !== f.facility) return false
    if (!q) return true
    return [r.dataHash, r.txHash, r.previousHash, r.dataPoint, r.recordType, r.facility, String(r.block)].some((v) =>
      v?.toLowerCase().includes(q),
    )
  })
}

/** `0x58f3…b4c5d` — head and tail of a hash. */
export function shortHash(h: string | null | undefined, head = 10, tail = 6): string {
  if (!h) return '—'
  const clean = h.replace(/^sha256:/, '')
  return clean.length <= head + tail + 1 ? clean : `${clean.slice(0, head)}…${clean.slice(-tail)}`
}

// ── Audit log ─────────────────────────────────────────────────────────────────

/** Actions the server writes today; the filter offers these. */
export const KNOWN_ACTIONS = [
  'auth.login',
  'user.create',
  'user.update',
  'user.roles_change',
  'role.update',
  'assignment.create',
  'assignment.submitted',
  'assignment.approved',
  'evidence.uploaded',
  'org_settings.update',
] as const
export const KNOWN_RESOURCE_TYPES = [
  'user',
  'role',
  'assignment',
  'organisation',
  'report',
  'evidence',
  'reporting_period',
] as const

/** A readable target for an event: name/email from details, else the id, else the type. */
export function auditTarget(row: AuditExplorerEntry): string {
  const d = row.details ?? {}
  const email = str(d.email)
  const name = str(d.name)
  if (name && email) return `${name} <${email}>`
  return email ?? name ?? row.resource_id ?? row.resource_type
}

export interface AuditFilterState {
  from: string
  to: string
  actorId: string
  actions: string[]
  resourceTypes: string[]
}

export const EMPTY_AUDIT_FILTERS: AuditFilterState = { from: '', to: '', actorId: '', actions: [], resourceTypes: [] }

export function auditFiltersActive(f: AuditFilterState): boolean {
  return Boolean(f.from || f.to || f.actorId || f.actions.length || f.resourceTypes.length)
}

// ── Auditor workspace ─────────────────────────────────────────────────────────

export interface FigureRow {
  item: NexusQuestionnaireItem
  /** Current approvals of this item (one per entity). Empty = not approved yet. */
  approvals: ApprovedValue[]
  /** Sum across entities when every approval is numeric; null otherwise. */
  total: number | null
  /** Text answer when the item is narrative and approved by one entity. */
  text: string | null
}

export interface FigureSection {
  name: string
  rows: FigureRow[]
}

/** The questionnaire, in tree order, grouped by section, each item with its current approvals. */
export function buildFigures(items: NexusQuestionnaireItem[], approved: ApprovedValue[]): FigureSection[] {
  const byQuestion = new Map<string, ApprovedValue[]>()
  for (const a of approved) if (a.current) byQuestion.set(a.questionId, [...(byQuestion.get(a.questionId) ?? []), a])
  const sections = new Map<string, FigureRow[]>()
  for (const item of items) {
    const approvals = byQuestion.get(item.id) ?? []
    const numeric = approvals.length > 0 && approvals.every((a) => a.value !== null)
    const single = approvals.length === 1 ? approvals[0] : null
    const row: FigureRow = {
      item,
      approvals,
      total: numeric ? approvals.reduce((s, a) => s + (a.value ?? 0), 0) : null,
      text: !numeric && single ? (single.valueText ?? single.narrativeBody) : null,
    }
    sections.set(item.section, [...(sections.get(item.section) ?? []), row])
  }
  return [...sections].map(([name, rows]) => ({ name, rows }))
}

export function filterFigures(
  sections: FigureSection[],
  query: string,
  approvedOnly: boolean,
  lang: string,
): FigureSection[] {
  const q = query.trim().toLowerCase()
  return sections
    .map((s) => ({
      ...s,
      rows: s.rows.filter((r) => {
        if (approvedOnly && r.approvals.length === 0) return false
        if (!q) return true
        const label = lang.startsWith('zh') ? (r.item.line_item_zh ?? r.item.line_item) : r.item.line_item
        return [r.item.gri_code, label, r.item.line_item, s.name].some((v) => v.toLowerCase().includes(q))
      }),
    }))
    .filter((s) => s.rows.length > 0)
}
