/**
 * Assurance engagements (api/org assurance views and actions). The publish
 * centre requests and manages them; the auditor view reads the same list.
 */
import { request } from '../http/client'

export type AssuranceOpinion = 'limited' | 'reasonable'
export type AssuranceStatus = 'pending' | 'signed' | 'rejected' | 'withdrawn'

export interface AssuranceRequest {
  id: string
  period_id: string
  auditor_name: string | null
  auditor_email: string
  auditor_firm: string | null
  opinion_type: AssuranceOpinion | null
  isae_reference: string | null
  signed_by: string | null
  signed_at: string | null
  status: AssuranceStatus
  requested_at: string
  has_upload_link: boolean
  statement_sha256: string | null
  notes: string | null
}

export interface AssuranceRequestInput {
  period_id: string
  auditor_email: string
  auditor_name?: string
  auditor_firm?: string
  opinion_type?: AssuranceOpinion
  isae_reference?: string
  notes?: string
}

const orgPost = <T>(body: Record<string, unknown>) => request<T>('/org', { method: 'POST', json: body })

export const assuranceApi = {
  /** Engagements of the organisation, optionally for one reporting period. */
  list: (periodId?: string | null, signal?: AbortSignal) =>
    request<AssuranceRequest[]>('/org', {
      query: { view: 'assurance-requests', period_id: periodId ?? undefined },
      signal,
    }),
  request: (payload: AssuranceRequestInput) =>
    orgPost<{ id: string; upload_token: string }>({ action: 'request-assurance', ...payload }),
  withdraw: (id: string) => orgPost<{ ok: true }>({ action: 'withdraw-assurance', id }),
  /** Issue a new one-time upload token; the previous link stops working. */
  rotateUploadToken: (id: string) => orgPost<{ upload_token: string }>({ action: 'rotate-upload-token', id }),
  uploadLink: (id: string) =>
    request<{ upload_token: string }>('/org', { query: { view: 'assurance-upload-link', id } }),
}
