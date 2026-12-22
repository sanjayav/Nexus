/**
 * Direct uploads the browser never confirmed.
 *
 * evidence-upload-url signs an object key and records it here
 * (storage_upload_intents); confirm-evidence-upload clears the record whether
 * it accepts or rejects the object. A record older than UPLOAD_INTENT_TTL_HOURS
 * means the upload was abandoned (tab closed, network lost after the PUT): the
 * daily sweep deletes the object, then the record.
 */
import type { Sql } from './db.js'
import type { Bucket, SupabaseStorage } from './storage.js'
import { log } from '../http/log.js'

export const UPLOAD_INTENT_TTL_HOURS = 24
const BATCH = 100

export async function recordUploadIntent(
  sql: Sql,
  i: { bucket: Bucket; path: string; orgId: string; userId: string | null },
): Promise<void> {
  await sql`
    INSERT INTO storage_upload_intents (object_path, bucket, org_id, created_by)
    VALUES (${i.path}, ${i.bucket}, ${i.orgId}, ${i.userId})
    ON CONFLICT (object_path) DO NOTHING
  `
}

/** True when `userId` of `orgId` signed this upload and it is still unconfirmed. */
export async function ownsUploadIntent(sql: Sql, path: string, orgId: string, userId: string | null): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM storage_upload_intents
     WHERE object_path = ${path} AND org_id = ${orgId} AND created_by IS NOT DISTINCT FROM ${userId}
  `
  return rows.length > 0
}

export async function clearUploadIntent(sql: Sql, path: string): Promise<void> {
  await sql`DELETE FROM storage_upload_intents WHERE object_path = ${path}`
}

export interface SweepStats {
  expired: number
  removed: number
  failedBatches: number
}

/**
 * Delete expired intents' objects and rows. An object that was confirmed in the
 * meantime has no intent any more, so it is never touched. A batch whose
 * storage delete fails keeps its rows for the next run.
 */
export async function sweepUploadIntents(
  sql: Sql,
  store: SupabaseStorage,
  now: Date = new Date(),
): Promise<SweepStats> {
  const cutoff = new Date(now.getTime() - UPLOAD_INTENT_TTL_HOURS * 3600_000).toISOString()
  const stats: SweepStats = { expired: 0, removed: 0, failedBatches: 0 }
  for (;;) {
    const rows = (await sql`
      SELECT object_path, bucket FROM storage_upload_intents
       WHERE created_at < ${cutoff}::timestamptz
       ORDER BY created_at LIMIT ${BATCH}
    `) as Array<{ object_path: string; bucket: Bucket }>
    if (rows.length === 0) break
    stats.expired += rows.length
    const byBucket = new Map<Bucket, string[]>()
    for (const r of rows) byBucket.set(r.bucket, [...(byBucket.get(r.bucket) ?? []), r.object_path])
    let failed = false
    for (const [bucket, paths] of byBucket) {
      try {
        await store.remove(bucket, paths)
        await sql`DELETE FROM storage_upload_intents WHERE object_path = ANY(${paths}::text[])`
        stats.removed += paths.length
      } catch (err) {
        failed = true
        stats.failedBatches += 1
        log.error('upload sweep: storage delete failed', { bucket, count: paths.length, err })
      }
    }
    // Stop rather than spin on a batch storage keeps refusing; the next run retries.
    if (failed || rows.length < BATCH) break
  }
  return stats
}
