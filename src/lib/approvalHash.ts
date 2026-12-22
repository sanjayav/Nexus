/**
 * Lets an auditor recompute an approval's content hash in the page. The
 * canonical form is shared with the server (shared/workflow/approvalCanonical.ts).
 */
import type { ApprovedValue } from './api/collection'
import { approvalCanonical, type ApprovalHashInput } from '../../shared/workflow/approvalCanonical'

const enc = new TextEncoder()

export { approvalCanonical }

export async function computeApprovalHashBrowser(v: ApprovalHashInput): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(approvalCanonical(v)))
  return (
    'sha256:' +
    Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  )
}

/** True when the stored hash matches the figures it claims to cover. */
export async function verifyApproval(v: ApprovedValue): Promise<boolean> {
  return (await computeApprovalHashBrowser(v)) === v.contentHash
}
