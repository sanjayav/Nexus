/**
 * Move file bytes that are still in the database into Supabase Storage —
 * MANUAL, DRY-RUN BY DEFAULT.
 *
 * After the cut-over, rows written before Supabase Storage was configured keep
 * their bytes in the row (evidence.file_bytes, report_artifacts.pdf_content);
 * the API reads both places (server/platform/storage.ts readStoredBytes), so this is
 * housekeeping (database size, backups), not a prerequisite.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/backfill-storage.ts            # dry run: counts only
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/backfill-storage.ts --apply    # move the bytes
 *
 * Per row: upload to the same key the API would use, read the object back and
 * compare SHA-256 with the bytes in the row (and, for a published PDF, with the
 * recorded pdf_sha256), and only then point the row at the object and clear
 * the in-row bytes — one UPDATE that only matches a row still holding its
 * bytes. Re-running is safe: an object left by an interrupted run is accepted
 * when its hash matches. Rows the buckets would refuse (type or size outside
 * the bucket rules, a published PDF whose bytes no longer match its hash, or
 * legacy evidence with no organisation) stay in the database and are listed.
 *
 * Same database rules as every script (scripts/_env.ts): a non-local
 * DATABASE_URL needs NODE_ENV=production or NEXUS_ALLOW_REMOTE_DB=1.
 */
import { createHash } from 'node:crypto'
import { createSql } from '../server/platform/db.js'
import { firstRow } from '../server/platform/pgSql.js'
import {
  BUCKETS,
  StorageError,
  evidenceObjectPath,
  reportPdfObjectPath,
  requireStorage,
  type Bucket,
  type SupabaseStorage,
} from '../server/platform/storage.js'
import { resolveEvidenceType } from '../server/collection/evidence.js'
import { loadLocalEnv, dbHost } from './_env.js'

loadLocalEnv('backfill-storage.ts')
const APPLY = process.argv.includes('--apply')
const BATCH = 25

if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL not set')
  process.exit(1)
}
const sql = createSql(process.env.DATABASE_URL)
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex')

/** Upload (or accept an identical object from an earlier run) and prove the stored bytes match. */
async function storeVerified(
  store: SupabaseStorage,
  bucket: Bucket,
  path: string,
  bytes: Buffer,
  type: string,
): Promise<void> {
  try {
    await store.upload(bucket, path, bytes, type)
  } catch (e) {
    if (!(e instanceof StorageError && e.code === 'exists')) throw e
  }
  const back = await store.download(bucket, path)
  if (sha256(back.bytes) !== sha256(bytes))
    throw new Error(`${bucket}/${path}: stored object does not match the row (left in place; row unchanged)`)
}

async function evidence(store: SupabaseStorage | null) {
  const c = firstRow(
    await sql`
    SELECT count(*) FILTER (WHERE org_id IS NOT NULL)::int AS movable,
           count(*) FILTER (WHERE org_id IS NULL)::int AS no_org
      FROM evidence WHERE file_bytes IS NOT NULL AND storage_path IS NULL`,
    'evidence count',
  )
  console.log(
    `evidence: ${c.movable} file(s) in the database to move; ${c.no_org} legacy file(s) without an organisation stay`,
  )
  if (!store) return
  let last = '00000000-0000-0000-0000-000000000000'
  let moved = 0
  const kept: string[] = []
  for (;;) {
    const rows = (await sql`
      SELECT id, org_id, assignment_id, filename, file_type, file_bytes
        FROM evidence
       WHERE file_bytes IS NOT NULL AND storage_path IS NULL AND org_id IS NOT NULL AND id > ${last}::uuid
       ORDER BY id LIMIT ${BATCH}`) as Array<{
      id: string
      org_id: string
      assignment_id: string | null
      filename: string
      file_type: string | null
      file_bytes: Buffer
    }>
    if (rows.length === 0) break
    for (const r of rows) {
      last = r.id
      const bytes = Buffer.from(r.file_bytes)
      const type = resolveEvidenceType(r.filename, r.file_type)
      if (!type || bytes.length > BUCKETS.evidence.fileSizeLimit) {
        kept.push(`${r.id} (${type ? 'larger than the bucket limit' : `type ${r.file_type ?? 'unknown'} not allowed`})`)
        continue
      }
      const path = r.assignment_id
        ? evidenceObjectPath(r.org_id, r.assignment_id, r.id)
        : `org/${r.org_id}/evidence/${r.id}`
      await storeVerified(store, 'evidence', path, bytes, type)
      const done = await sql`
        UPDATE evidence SET storage_path = ${path}, file_bytes = NULL
         WHERE id = ${r.id} AND storage_path IS NULL AND file_bytes IS NOT NULL RETURNING id`
      if (done.length) moved++
    }
    console.log(`  … ${moved} moved`)
  }
  console.log(
    `  ✓ evidence: ${moved} moved${kept.length ? `, ${kept.length} kept in the database:\n    ${kept.join('\n    ')}` : ''}`,
  )
}

async function reportPdfs(store: SupabaseStorage | null) {
  const c = firstRow(
    await sql`SELECT count(*)::int AS n FROM report_artifacts WHERE pdf_content IS NOT NULL AND pdf_storage_path IS NULL`,
    'report_artifacts count',
  )
  console.log(`report_artifacts: ${c.n} published PDF(s) in the database to move`)
  if (!store) return
  let last = '00000000-0000-0000-0000-000000000000'
  let moved = 0
  const kept: string[] = []
  for (;;) {
    const rows = (await sql`
      SELECT id, org_id, pdf_content, pdf_sha256
        FROM report_artifacts
       WHERE pdf_content IS NOT NULL AND pdf_storage_path IS NULL AND id > ${last}::uuid
       ORDER BY id LIMIT ${BATCH}`) as Array<{
      id: string
      org_id: string | null
      pdf_content: Buffer
      pdf_sha256: string | null
    }>
    if (rows.length === 0) break
    for (const r of rows) {
      last = r.id
      const bytes = Buffer.from(r.pdf_content)
      // A published PDF whose bytes no longer match its recorded hash is evidence of a problem: never "fix" it by moving it.
      if (!r.org_id || !r.pdf_sha256 || sha256(bytes) !== r.pdf_sha256) {
        kept.push(`${r.id} (${r.org_id ? 'bytes do not match pdf_sha256' : 'no organisation'})`)
        continue
      }
      if (bytes.length > BUCKETS['report-artifacts'].fileSizeLimit) {
        kept.push(`${r.id} (larger than the bucket limit)`)
        continue
      }
      const path = reportPdfObjectPath(r.org_id, r.id)
      await storeVerified(store, 'report-artifacts', path, bytes, 'application/pdf')
      const done = await sql`
        UPDATE report_artifacts SET pdf_storage_path = ${path}, pdf_content = NULL
         WHERE id = ${r.id} AND pdf_storage_path IS NULL AND pdf_content IS NOT NULL RETURNING id`
      if (done.length) moved++
    }
    console.log(`  … ${moved} moved`)
  }
  console.log(
    `  ✓ report PDFs: ${moved} moved${kept.length ? `, ${kept.length} kept in the database:\n    ${kept.join('\n    ')}` : ''}`,
  )
}

async function main() {
  const store = requireStorage()
  console.log(
    `▶ backfill-storage → ${dbHost(process.env.DATABASE_URL)}${APPLY ? '' : ' (dry run — pass --apply to move files)'}\n`,
  )
  await evidence(APPLY ? store : null)
  await reportPdfs(APPLY ? store : null)
  await sql.end()
}

main().catch(async (e) => {
  console.error('✗ ' + (e instanceof Error ? e.message : String(e)))
  await sql.end().catch(() => {})
  process.exit(1)
})
