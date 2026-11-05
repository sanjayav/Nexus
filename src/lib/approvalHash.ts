/**
 * Browser mirror of computeApprovalHash (api/_approvedValues.ts) and of the
 * SQL function nexus_approval_hash (migration 0201): lets an auditor recompute
 * an approval's content hash in the page. A test asserts all three agree.
 */
import type { ApprovedValue } from './api'

const enc = new TextEncoder()
const field = (x: string | null): string => (x === null ? '-;' : `${enc.encode(x).length}:${x};`)

export function approvalCanonical(v: Pick<ApprovedValue, 'assignmentId' | 'questionId' | 'entityId' | 'periodId' | 'valueText' | 'unit' | 'narrativeBody' | 'evidenceIds'>): string {
  const evidence = [...v.evidenceIds].sort().join(',')
  return 'nexus.approval.v1'
    + field(v.assignmentId) + field(v.questionId ?? null) + field(v.entityId ?? null) + field(v.periodId ?? null)
    + field(v.valueText) + field(v.unit) + field(v.narrativeBody) + field(evidence)
}

export async function computeApprovalHashBrowser(v: Parameters<typeof approvalCanonical>[0]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(approvalCanonical(v)))
  return 'sha256:' + Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/** True when the stored hash matches the figures it claims to cover. */
export async function verifyApproval(v: ApprovedValue): Promise<boolean> {
  return (await computeApprovalHashBrowser(v)) === v.contentHash
}
