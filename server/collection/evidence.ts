/**
 * Evidence files on an assignment: where the bytes go, how a browser gets
 * them, and the one statement that records a file.
 *
 * Upload, two ways (api/workflow/index.ts):
 *   inline   POST upload-evidence { content_base64 } — the API receives the
 *            bytes. Base64 inflates a file by a third and Vercel caps request
 *            bodies at 4.5 MB, so this only suits small files (and API clients).
 *   direct   POST evidence-upload-url → the browser PUTs the file straight to a
 *            signed Supabase Storage URL for one object key
 *            (org/<org>/assignments/<assignment>/<evidence id>), then
 *            POST confirm-evidence-upload — the API reads the object back,
 *            checks size and type, hashes it and records it. Without Supabase
 *            Storage the first call answers { mode: 'inline' }.
 *
 * Download: GET evidence-link → a URL valid for 60 seconds, issued only after
 * the same organisation + scope checks as the file itself. For Supabase
 * Storage it is a signed object URL; for bytes in the database it is
 * /api/workflow?view=evidence-file with a ticket (a purpose JWT bound to that
 * one evidence id and user, re-checked against the account on use).
 */
import { signPurposeToken, verifyPurposeToken, type TokenPayload } from '../auth/tokens.js'
import { getDb, type Sql } from '../platform/db.js'
import { log } from '../http/log.js'
import { EVIDENCE_MIME_TYPES } from '../platform/storage.js'

export const DOWNLOAD_TICKET_TTL = '60s'
const ticketPurpose = (evidenceId: string) => `evidence-download:${evidenceId}`

const BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

const ALLOWED: ReadonlySet<string> = new Set(EVIDENCE_MIME_TYPES)

export function isEvidenceType(type: string | null | undefined): type is string {
  return !!type && ALLOWED.has(type)
}

/**
 * The content type a file is stored with: the declared type when it is on the
 * allow-list, else one inferred from the extension (browsers often send '' for
 * CSV and XLS). Null when neither yields an accepted type.
 */
export function resolveEvidenceType(filename: string, declared: string | null | undefined): string | null {
  const type = declared?.split(';')[0]?.trim().toLowerCase()
  if (type) return ALLOWED.has(type) ? type : null
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase()
  return ext ? (BY_EXTENSION[ext] ?? null) : null
}

export interface EvidenceRecord {
  id: string
  filename: string
  file_type: string | null
  file_size: number
  file_hash: string
  uploaded_at: string
  row_version: number
}

/**
 * Record a file on an assignment in ONE statement: the evidence row, the
 * assignment's evidence_ids / preparer / version, and the audit row. Nothing
 * is written unless the assignment is still editable — null means it was not
 * (the caller then discards an uploaded object).
 */
export async function recordEvidence(
  sql: Sql,
  who: { sub: string; org: string; ip: string | null },
  f: {
    assignmentId: string
    evidenceId: string
    filename: string
    fileType: string | null
    size: number
    hash: string
    bytes: Buffer | null
    storagePath: string | null
  },
): Promise<EvidenceRecord | null> {
  const out = (await sql`
    WITH upd AS (
      UPDATE question_assignments
         SET evidence_ids = COALESCE(evidence_ids, '[]'::jsonb) || jsonb_build_array(${f.evidenceId}::text),
             prepared_by = ${who.sub}::uuid,
             row_version = row_version + 1, last_updated = now()
       WHERE id = ${f.assignmentId} AND org_id = ${who.org} AND status IN ('not_started', 'in_progress', 'rejected')
      RETURNING id, org_id, row_version
    ), ev AS (
      INSERT INTO evidence (id, assignment_id, org_id, filename, file_type, file_size, file_bytes, storage_path, uploaded_by, file_hash)
      SELECT ${f.evidenceId}::uuid, upd.id, upd.org_id, ${f.filename}, ${f.fileType}, ${f.size}, ${f.bytes}, ${f.storagePath}, ${who.sub}::uuid, ${f.hash}
        FROM upd
      RETURNING id, filename, file_type, file_size, file_hash, uploaded_at
    ), aud AS (
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
      SELECT upd.org_id, ${who.sub}::uuid, 'assignment.evidence_add', 'assignment', upd.id,
             jsonb_build_object('kind', 'evidence', 'evidence_id', ${f.evidenceId}::text, 'filename', ${f.filename}::text,
                                'sha256', ${f.hash}::text, 'bytes', ${f.size}::int,
                                'storage', ${f.storagePath ? 'supabase' : 'database'}::text),
             ${who.ip}
        FROM upd
      RETURNING id
    )
    SELECT ev.*, (SELECT row_version FROM upd) AS row_version FROM ev
  `) as EvidenceRecord[]
  return out.at(0) ?? null
}

/** A 60-second ticket that opens one evidence file as this user. */
export function issueDownloadTicket(token: TokenPayload, evidenceId: string): Promise<string> {
  return signPurposeToken(
    {
      sub: token.sub,
      org: token.org,
      email: token.email,
      org_region: token.org_region,
      purpose: ticketPurpose(evidenceId),
    },
    DOWNLOAD_TICKET_TTL,
  )
}

/** Who a redeemed ticket stands for: the user, and the roles that decide their collection scope. */
export interface TicketHolder extends TokenPayload {
  roleSlugs: Set<string>
}

/**
 * The user a ticket stands for, if it is valid for this evidence id and the
 * account passes the same checks a session gets (server/auth/principal.ts):
 * still active, still in that organisation, organisation not suspended.
 * Fails closed when the account cannot be checked.
 */
export async function redeemDownloadTicket(ticket: string, evidenceId: string): Promise<TicketHolder | null> {
  if (!ticket || ticket.length > 4096) return null
  const claims = await verifyPurposeToken(ticket, ticketPurpose(evidenceId))
  if (!claims) return null
  try {
    const rows = (await getDb()`
      SELECT u.is_active, u.org_id, o.status AS org_status,
             ARRAY(SELECT DISTINCT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
                    WHERE ur.user_id = u.id) AS slugs
        FROM users u LEFT JOIN organisations o ON o.id = u.org_id
       WHERE u.id = ${claims.sub} LIMIT 1
    `) as Array<{
      is_active: boolean | null
      org_id: string | null
      org_status: string | null
      slugs: Array<string | null> | null
    }>
    const u = rows.at(0)
    if (!u || u.is_active === false || u.org_id !== claims.org || u.org_status === 'suspended') return null
    const roleSlugs = new Set((u.slugs ?? []).filter((x): x is string => Boolean(x)))
    return { sub: claims.sub, org: claims.org, email: claims.email, org_region: claims.org_region, roleSlugs }
  } catch (e) {
    log.error('evidence ticket account check failed', { err: e })
    return null
  }
}
