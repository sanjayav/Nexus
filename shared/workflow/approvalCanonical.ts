/**
 * Canonical form of an approved value, hashed into its content hash.
 *
 * One definition for the server (server-side hash on approval), the browser
 * (an auditor recomputes the hash in the page) and the SQL function
 * nexus_approval_hash (migration 0201). collection-workflow.integration.test.ts
 * asserts all three agree.
 *
 * Each field is `<utf8 byte length>:<text>;` or `-;` for null; evidence ids
 * are sorted in code-unit order (= COLLATE "C") and comma-joined.
 */
export interface ApprovalHashInput {
  assignmentId: string
  questionId?: string | null
  entityId?: string | null
  periodId?: string | null
  /** Decimal text as returned in `valueText` (or null). */
  valueText: string | null
  unit: string | null
  narrativeBody: string | null
  evidenceIds: readonly string[]
}

export const APPROVAL_HASH_VERSION = 'nexus.approval.v1'

const utf8 = new TextEncoder()
const field = (x: string | null): string => (x === null ? '-;' : `${utf8.encode(x).length}:${x};`)

export function approvalCanonical(v: ApprovalHashInput): string {
  const evidence = [...v.evidenceIds].sort().join(',')
  return (
    APPROVAL_HASH_VERSION +
    field(v.assignmentId) +
    field(v.questionId ?? null) +
    field(v.entityId ?? null) +
    field(v.periodId ?? null) +
    field(v.valueText) +
    field(v.unit) +
    field(v.narrativeBody) +
    field(evidence)
  )
}
