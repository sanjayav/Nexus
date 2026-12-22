/**
 * Assurance endpoints: the hash-chained ledger and its Bitcoin anchors
 * (api/blockchain), the audit-log explorer (api/audit) and the auditor's
 * statement upload (public, one-shot upload token). The organisation's
 * assurance engagements are shared with the publish centre:
 * src/lib/api/assurance.ts.
 *
 * Every call goes through the one HTTP client (src/lib/http/client.ts).
 * Pages read server state through the hooks in ./queries.ts.
 */
import i18next from 'i18next'
import {
  ASSURANCE_STATEMENT_MAX_BYTES,
  type AssuranceUploadTarget,
  type SubmitAssuranceStatement,
} from '../../../shared/contracts/org'
import { ApiError, downloadFile, request, uploadToSignedUrl } from '../../lib/http/client'

// ── Ledger (api/blockchain) ───────────────────────────────────────────────────

export interface ApiBlockchainRecord {
  id: string
  record_type: string
  reference_id: string | null
  data_hash: string
  previous_hash: string | null
  block_number: number
  transaction_hash: string
  verifier_did: string | null
  facility_name: string | null
  event_type: string | null
  status: 'submitted' | 'confirmed' | 'anchored'
  metadata: Record<string, unknown> | null
  created_at: string
}

export interface ChainVerifyReport {
  verified: boolean
  totalRecords: number
  brokenAt: number | null
  brokenReason?: string
  tipHash: string | null
}

export interface ChainAnchor {
  id: string
  tip_hash: string
  tip_block_number: number
  anchor_method: string
  calendar_url: string | null
  receipt_size: number | null
  status: 'pending' | 'confirmed' | 'failed'
  error_message: string | null
  anchored_at: string
  confirmed_at: string | null
  bitcoin_block_height: number | null
}

export interface AnchorTipResult {
  ok: boolean
  anchor_id: string
  tip_hash: string
  tip_block: number
  receipt_size: number
  anchored_at: string
  status: string
  note?: string
  alreadyAnchored?: boolean
}

export interface LedgerFilter {
  record_type?: string
  status?: string
  facility_name?: string
}

export const blockchain = {
  list: (params: LedgerFilter = {}, signal?: AbortSignal) =>
    request<ApiBlockchainRecord[]>('/blockchain', { query: { ...params }, signal }),
  create: (data: {
    record_type: string
    reference_id?: string
    facility_name: string
    event_type: string
    metadata?: Record<string, unknown>
  }) => request<ApiBlockchainRecord>('/blockchain', { method: 'POST', json: data }),
  verify: (signal?: AbortSignal) => request<ChainVerifyReport>('/blockchain', { query: { view: 'verify' }, signal }),
  listAnchors: (signal?: AbortSignal) => request<ChainAnchor[]>('/blockchain', { query: { view: 'anchors' }, signal }),
  anchorTip: () => request<AnchorTipResult>('/blockchain', { method: 'POST', json: { action: 'anchor-tip' } }),
  /** Save the OpenTimestamps receipt of an anchor. */
  downloadAnchorReceipt: (anchorId: string, filename: string) =>
    downloadFile('/blockchain', filename, { query: { view: 'anchor-receipt', anchor_id: anchorId } }),
}

// ── Audit log (api/audit) ─────────────────────────────────────────────────────

export interface ApiAuditEntry {
  id: string
  user_id: string | null
  user_name: string | null
  action: string
  resource_type: string
  resource_id: string | null
  details: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface AuditExplorerParams {
  from?: string
  to?: string
  actorId?: string
  actions?: string[]
  resourceTypes?: string[]
  limit?: number
  offset?: number
}

export interface AuditExplorerEntry {
  id: string
  user_id: string | null
  user_name: string | null
  user_email: string | null
  action: string
  resource_type: string
  resource_id: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
  created_at: string
}

export interface AuditExplorerResponse {
  rows: AuditExplorerEntry[]
  total: number
  limit: number
  offset: number
}

function auditQuery(params: AuditExplorerParams = {}): Record<string, string | number | undefined> {
  return {
    from: params.from || undefined,
    to: params.to || undefined,
    actorId: params.actorId || undefined,
    actions: params.actions?.length ? params.actions.join(',') : undefined,
    resourceTypes: params.resourceTypes?.length ? params.resourceTypes.join(',') : undefined,
    limit: params.limit,
    offset: params.offset,
  }
}

export const auditLog = {
  /** Narrow legacy list filter. */
  list: (params: { resource_type?: string; user_id?: string } = {}) =>
    request<ApiAuditEntry[]>('/audit', { query: { ...params } }),
  /** Paginated, multi-filter explorer (/admin/audit). */
  explore: (params?: AuditExplorerParams, signal?: AbortSignal) =>
    request<AuditExplorerResponse>('/audit', { query: auditQuery(params), signal }),
  /** CSV of every event matching the filters (no paging). */
  exportCsv: (params: Omit<AuditExplorerParams, 'limit' | 'offset'>, filename: string) =>
    downloadFile('/audit', filename, { query: { ...auditQuery(params), format: 'csv' } }),
}

// ── Auditor statement upload (public) ─────────────────────────────────────────
//
// Two steps (shared/contracts/org.ts): ask for an upload target, then either
// PUT the PDF straight to object storage and submit its upload_id ('direct'),
// or send it inline as base64 when the deployment has no object storage
// ('inline'). Never both. Every call is authorised by the one-shot
// upload_token, not a session.

/** Largest statement PDF the server accepts (10 MB). */
export const STATEMENT_MAX_BYTES = ASSURANCE_STATEMENT_MAX_BYTES

export type AssuranceStatementPayload = Omit<
  SubmitAssuranceStatement,
  'action' | 'statement_upload_id' | 'statement_pdf_b64'
>

const publicOrgPost = <T>(json: Record<string, unknown>) => request<T>('/org', { method: 'POST', auth: false, json })

/** Where the statement's bytes go, given its size. */
export function statementUploadTarget(uploadToken: string, fileSize: number): Promise<AssuranceUploadTarget> {
  return publicOrgPost<AssuranceUploadTarget>({
    action: 'assurance-statement-upload-url',
    upload_token: uploadToken,
    file_size: fileSize,
  })
}

/**
 * Submit the sign-off, uploading the PDF first when there is one. Server
 * refusals arrive as ApiError with a localised message: 413 statement_too_large,
 * 415 invalid_pdf, 404 upload_missing, 400 empty_file.
 */
export async function submitAssuranceStatement(
  payload: AssuranceStatementPayload,
  file: Blob | null,
): Promise<{ ok: boolean }> {
  const submit = (extra: Pick<SubmitAssuranceStatement, 'statement_upload_id' | 'statement_pdf_b64'>) =>
    publicOrgPost<{ ok: boolean }>({ action: 'submit-assurance-statement', ...payload, ...extra })
  if (!file) return submit({})
  if (file.size > STATEMENT_MAX_BYTES) {
    throw new ApiError({ status: 413, code: 'statement_too_large', message: i18next.t('auditor.upload.tooLarge') })
  }
  const target = await statementUploadTarget(payload.upload_token, file.size)
  if (file.size > target.max_bytes) {
    throw new ApiError({ status: 413, code: 'statement_too_large', message: i18next.t('auditor.upload.tooLarge') })
  }
  if (target.mode === 'direct') {
    await uploadToSignedUrl(target.upload_url, file, target.content_type)
    return submit({ statement_upload_id: target.upload_id })
  }
  return submit({ statement_pdf_b64: await fileToBase64(file) })
}

/** Base64 of a file's bytes, chunked so a large PDF doesn't overflow the call stack. */
export async function fileToBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
