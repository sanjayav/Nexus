/**
 * Third-party assurance (鉴证). Signed-in side: list requests, request /
 * withdraw, show or rotate the upload link. Public side: the assurance
 * provider submits the signed statement with the one-shot upload_token
 * (no account in our user table).
 *
 * The statement PDF goes to Supabase Storage (bucket report-artifacts →
 * statement_storage_path) when storage is configured, otherwise into
 * assurance_requests.statement_pdf (BYTEA). Migration 0503 allows at most one
 * of the two per row.
 *
 * With storage the browser uploads the file itself (assurance-statement-upload-url
 * issues a signed upload URL for org/<org>/assurance/<id>-<upload>.pdf), because
 * a PDF inside the JSON body would exceed the 4.5 MB request limit of the
 * serverless runtime; submit then reads the object back and checks it. The
 * contract is in shared/contracts/org.ts.
 */
import * as crypto from 'crypto'
import { AppError, httpError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { firstRow } from '../../platform/pgSql.js'
import { q } from '../../http/validate.js'
import type { PublicActionContext } from '../../http/context.js'
import { appendChainRecord } from '../../ledger/hashChain.js'
import { assertOwnedAll } from '../../collection/ownership.js'
import {
  assuranceStatementObjectPath,
  assuranceStatementUploadPath,
  discardObject,
  getStorage,
  requireStorage,
  SIGNED_UPLOAD_TTL_SECONDS,
  StorageError,
  StorageNotConfiguredError,
  storageMode,
  type SupabaseStorage,
} from '../../platform/storage.js'
import { clearUploadIntent, recordUploadIntent } from '../../platform/uploadSweep.js'
import {
  ASSURANCE_STATEMENT_CONTENT_TYPE,
  ASSURANCE_STATEMENT_MAX_BYTES,
  assuranceStatementUploadUrlBody,
  requestAssuranceBody,
  rotateUploadTokenBody,
  submitAssuranceStatementBody,
  withdrawAssuranceBody,
  type AssuranceStatementUploadUrl,
  type AssuranceUploadTarget,
  type SubmitAssuranceStatement,
} from '../../../shared/contracts/org.js'
import type { Sql } from '../../platform/db.js'
import { orgAction, publicOrgAction, viewQuery } from '../kit.js'
import { findByPublicToken, forgetPublicToken, indexPublicToken } from '../../platform/publicTokens.js'

const DEFAULT_ISAE = 'ISAE 3000 (Revised)'
const PDF_MAGIC = '%PDF-'

/**
 * Upload limits: per client IP, and per upload link (keyed by a hash, never the raw token).
 * Issuing an upload URL and submitting are counted separately, with the same limits.
 */
export const ASSURANCE_SUBMIT_LIMITS = {
  perIp: { max: 10, windowSeconds: 600 },
  perToken: { max: 5, windowSeconds: 3600 },
} as const

const sha256 = (b: Buffer | string) => crypto.createHash('sha256').update(b).digest('hex')

/** Decoded statement bytes, or null when none was sent. Throws 413 / 415 for an oversized or non-PDF file. */
export function decodeStatementPdf(b64: string | null | undefined): Buffer | null {
  if (!b64) return null
  const clean = b64.replace(/\s+/g, '')
  if (clean === '') return null
  // base64 is 4 chars per 3 bytes; check before allocating.
  if (Math.floor(clean.length / 4) * 3 > ASSURANCE_STATEMENT_MAX_BYTES + 2)
    throw new AppError(413, 'statement_too_large')
  const bytes = Buffer.from(clean, 'base64')
  if (bytes.length > ASSURANCE_STATEMENT_MAX_BYTES) throw new AppError(413, 'statement_too_large')
  if (bytes.subarray(0, PDF_MAGIC.length).toString('latin1') !== PDF_MAGIC) throw new AppError(415, 'invalid_pdf')
  return bytes
}

const isPdf = (bytes: Buffer) => bytes.subarray(0, PDF_MAGIC.length).toString('latin1') === PDF_MAGIC

type PendingRequest = { sql: Sql; row: { id: string; org_id: string; status: string; auditor_firm: string | null } }

/** The pending request behind an upload link, in its organisation's region database. */
async function pendingRequest(token: string): Promise<PendingRequest> {
  // The token does not name its organisation: the control-plane token index routes it to the
  // organisation's region database, and everything after this reads and writes there only.
  const found = await findByPublicToken('assurance_upload', token, async (db) => {
    const rows = (await db`
      SELECT id, org_id, status, auditor_firm FROM assurance_requests WHERE upload_token = ${token}
    `) as Array<PendingRequest['row']>
    return rows.at(0)
  })
  if (!found) throw new AppError(404, 'assurance_token_invalid')
  if (found.row.status === 'signed') throw new AppError(409, 'assurance_already_signed')
  if (found.row.status === 'withdrawn') throw new AppError(409, 'assurance_withdrawn')
  return found
}

async function limitAttempts(ctx: PublicActionContext, step: 'submit' | 'upload-url', token: string) {
  await ctx.rateLimit({ key: `assurance:${step}:${ctx.ip}`, ...ASSURANCE_SUBMIT_LIMITS.perIp, failClosed: true })
  await ctx.rateLimit({
    key: `assurance:${step}:token:${sha256(token)}`,
    ...ASSURANCE_SUBMIT_LIMITS.perToken,
    failClosed: true,
  })
}

/** Storage failures in the statement contract: a missing object is 404 upload_missing. */
async function statementStorage<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (e) {
    if (e instanceof StorageError && e.code === 'not_found')
      throw new AppError(404, 'upload_missing', { log: e.message })
    if (e instanceof StorageError || e instanceof StorageNotConfiguredError) throw e.toAppError()
    throw e
  }
}

/** A signed upload URL for the statement, or 'inline' when there is no object storage. */
async function statementUploadUrl(
  ctx: PublicActionContext,
  b: AssuranceStatementUploadUrl,
): Promise<AssuranceUploadTarget> {
  await limitAttempts(ctx, 'upload-url', b.upload_token)
  if (b.file_size === 0) throw new AppError(400, 'empty_file')
  if (b.file_size > ASSURANCE_STATEMENT_MAX_BYTES) throw new AppError(413, 'statement_too_large')
  const { sql, row } = await pendingRequest(b.upload_token)

  const store = getStorage()
  if (!store) return { mode: 'inline', max_bytes: ASSURANCE_STATEMENT_MAX_BYTES }
  const uploadId = crypto.randomUUID()
  const path = assuranceStatementUploadPath(row.org_id, row.id, uploadId)
  // Recorded first: an upload that is never submitted is removed by the daily sweep.
  await recordUploadIntent(sql, { bucket: 'report-artifacts', path, orgId: row.org_id, userId: null })
  const signed = await statementStorage(() => store.signedUploadUrl('report-artifacts', path))
  return {
    mode: 'direct',
    upload_id: uploadId,
    upload_url: signed.url,
    content_type: ASSURANCE_STATEMENT_CONTENT_TYPE,
    expires_in: SIGNED_UPLOAD_TTL_SECONDS,
    max_bytes: ASSURANCE_STATEMENT_MAX_BYTES,
  }
}

/**
 * Read a direct upload back and check it. The key is rebuilt from the request
 * the token resolved to, so a caller can only ever claim an object under that
 * request. A refused object is deleted; from here the sweep has nothing to do.
 */
async function takeUploadedStatement(
  sql: Sql,
  row: PendingRequest['row'],
  uploadId: string,
): Promise<{ store: SupabaseStorage; path: string; bytes: Buffer }> {
  const store = await statementStorage(() => Promise.resolve(requireStorage()))
  const path = assuranceStatementUploadPath(row.org_id, row.id, uploadId)
  const obj = await statementStorage(() => store.download('report-artifacts', path))
  await clearUploadIntent(sql, path)
  const bytes = obj.bytes
  if (bytes.length === 0 || bytes.length > ASSURANCE_STATEMENT_MAX_BYTES || !isPdf(bytes)) {
    await discardObject(store, 'report-artifacts', path, 'assurance statement rejected on submit')
    if (bytes.length === 0) throw new AppError(400, 'empty_file')
    if (bytes.length > ASSURANCE_STATEMENT_MAX_BYTES) throw new AppError(413, 'statement_too_large')
    throw new AppError(415, 'invalid_pdf')
  }
  return { store, path, bytes }
}

async function submitStatement(ctx: PublicActionContext, b: SubmitAssuranceStatement) {
  await limitAttempts(ctx, 'submit', b.upload_token)
  const inline = decodeStatementPdf(b.statement_pdf_b64)
  const { sql, row: ar } = await pendingRequest(b.upload_token)

  let pdf: Buffer | null = inline
  let storagePath: string | null = null
  if (b.statement_upload_id) {
    const taken = await takeUploadedStatement(sql, ar, b.statement_upload_id)
    pdf = taken.bytes
    storagePath = taken.path
  } else if (inline && storageMode() === 'supabase') {
    storagePath = assuranceStatementObjectPath(ar.org_id, ar.id)
    await requireStorage().upload('report-artifacts', storagePath, inline, ASSURANCE_STATEMENT_CONTENT_TYPE)
  }
  const isae = b.isae_reference || DEFAULT_ISAE
  let updated: Array<{ id: string }>
  try {
    // Only a still-pending request with this token is signed (a concurrent submit or withdrawal wins).
    updated = (await sql`
      UPDATE assurance_requests SET
        auditor_firm = COALESCE(${b.auditor_firm || null}, auditor_firm),
        signed_by = ${b.signed_by},
        signed_at = now(),
        opinion_type = ${b.opinion_type},
        isae_reference = ${isae},
        notes = ${b.notes || null},
        statement_pdf = ${storagePath ? null : pdf},
        statement_storage_path = ${storagePath},
        statement_sha256 = ${pdf ? sha256(pdf) : null},
        status = 'signed',
        upload_token = NULL
      WHERE id = ${ar.id} AND upload_token = ${b.upload_token} AND status = 'pending'
      RETURNING id
    `) as Array<{ id: string }>
  } catch (e) {
    if (storagePath) await discardObject(requireStorage(), 'report-artifacts', storagePath, 'assurance update failed')
    throw e
  }
  if (updated.length === 0) {
    if (storagePath)
      await discardObject(requireStorage(), 'report-artifacts', storagePath, 'assurance request no longer pending')
    throw new AppError(409, 'assurance_not_pending')
  }

  // The link is spent: a replay is refused by the token index as well as by the row.
  await forgetPublicToken('assurance_upload', b.upload_token, ctx.db)

  // Report versions that waited on this assurance are no longer drafts.
  await sql`UPDATE report_artifacts SET is_draft = false WHERE assurance_request_id = ${ar.id} AND org_id = ${ar.org_id}`
  await appendChainRecord(sql, ar.org_id, {
    record_type: 'assurance_signed',
    reference_id: ar.id,
    event_type: 'Anchored',
    facility_name: b.auditor_firm || ar.auditor_firm || null,
    metadata: { signed_by: b.signed_by, opinion_type: b.opinion_type, isae_reference: isae },
  })
  return { ok: true }
}

export const views = {
  'assurance-requests': orgAction({
    permission: 'reports.view',
    schema: viewQuery('assurance-requests', { period_id: q.uuid().optional() }),
    run: async (ctx, input) => ctx.sql`
      SELECT id, period_id, auditor_name, auditor_email, auditor_firm,
             opinion_type, isae_reference, signed_by, signed_at, status,
             requested_at, upload_token IS NOT NULL AS has_upload_link,
             statement_sha256, notes
      FROM assurance_requests
      WHERE org_id = ${ctx.orgId} AND (${input.period_id ?? null}::uuid IS NULL OR period_id = ${input.period_id ?? null}::uuid)
      ORDER BY requested_at DESC
    `,
  }),

  'assurance-upload-link': orgAction({
    permission: 'reports.publish',
    schema: viewQuery('assurance-upload-link', { id: q.uuid() }),
    run: async (ctx, input) => {
      const rows = (await ctx.sql`
        SELECT upload_token FROM assurance_requests WHERE id = ${input.id} AND org_id = ${ctx.orgId}
      `) as Array<{ upload_token: string | null }>
      const request = rows[0]
      if (!request) throw httpError.notFound()
      if (!request.upload_token) throw new AppError(409, 'upload_link_inactive')
      return { upload_token: request.upload_token }
    },
  }),
}

export const actions = {
  'request-assurance': orgAction({
    permission: 'reports.publish',
    schema: requestAssuranceBody,
    run: async (ctx, b) => {
      const { sql, orgId, principal } = ctx
      await assertOwnedAll(sql, orgId, [['reporting_periods', [b.period_id]]])
      const uploadToken = crypto.randomUUID()
      await indexPublicToken('assurance_upload', uploadToken, orgId, ctx.db)
      const rows = (await sql`
        INSERT INTO assurance_requests (
          org_id, period_id, requested_by,
          auditor_name, auditor_email, auditor_firm,
          opinion_type, isae_reference, notes, upload_token
        ) VALUES (
          ${orgId}, ${b.period_id}, ${principal.sub},
          ${b.auditor_name || null}, ${b.auditor_email}, ${b.auditor_firm || null},
          ${b.opinion_type || null}, ${b.isae_reference || DEFAULT_ISAE}, ${b.notes || null}, ${uploadToken}
        ) RETURNING id
      `) as Array<{ id: string }>
      const { id } = firstRow(rows, 'INSERT INTO assurance_requests')
      await appendChainRecord(sql, orgId, {
        record_type: 'assurance_requested',
        reference_id: id,
        event_type: 'Submitted',
        facility_name: b.auditor_firm || b.auditor_email,
        metadata: {
          auditor_email: b.auditor_email,
          auditor_firm: b.auditor_firm ?? null,
          opinion_type: b.opinion_type ?? null,
          requester: principal.email,
        },
      })
      return created({ ok: true, id, upload_token: uploadToken })
    },
  }),

  'withdraw-assurance': orgAction({
    permission: 'reports.publish',
    schema: withdrawAssuranceBody,
    run: async (ctx, b) => {
      const rows = (await ctx.sql`
        WITH prev AS (
          SELECT id, upload_token FROM assurance_requests
           WHERE id = ${b.id} AND org_id = ${ctx.orgId} AND status = 'pending'
           FOR UPDATE
        )
        UPDATE assurance_requests ar SET status = 'withdrawn', upload_token = NULL
          FROM prev WHERE ar.id = prev.id
        RETURNING ar.id, prev.upload_token AS previous_token
      `) as Array<{ id: string; previous_token: string | null }>
      const row = rows.at(0)
      if (!row) throw new AppError(409, 'assurance_not_pending')
      if (row.previous_token) await forgetPublicToken('assurance_upload', row.previous_token, ctx.db)
      return { ok: true }
    },
  }),

  /** A fresh link when the previous one was lost or leaked. */
  'rotate-upload-token': orgAction({
    permission: 'reports.publish',
    schema: rotateUploadTokenBody,
    run: async (ctx, b) => {
      const uploadToken = crypto.randomUUID()
      await indexPublicToken('assurance_upload', uploadToken, ctx.orgId, ctx.db)
      const rows = (await ctx.sql`
        WITH prev AS (
          SELECT id, upload_token FROM assurance_requests
           WHERE id = ${b.id} AND org_id = ${ctx.orgId} AND status = 'pending'
           FOR UPDATE
        )
        UPDATE assurance_requests ar SET upload_token = ${uploadToken}
          FROM prev WHERE ar.id = prev.id
        RETURNING ar.id, prev.upload_token AS previous_token
      `) as Array<{ id: string; previous_token: string | null }>
      const row = rows.at(0)
      if (!row) {
        await forgetPublicToken('assurance_upload', uploadToken, ctx.db)
        throw new AppError(409, 'assurance_not_pending')
      }
      if (row.previous_token) await forgetPublicToken('assurance_upload', row.previous_token, ctx.db)
      return { ok: true, upload_token: uploadToken }
    },
  }),
}

export const publicActions = {
  'assurance-statement-upload-url': publicOrgAction({
    schema: assuranceStatementUploadUrlBody,
    run: statementUploadUrl,
  }),
  'submit-assurance-statement': publicOrgAction({
    schema: submitAssuranceStatementBody,
    run: submitStatement,
  }),
}
