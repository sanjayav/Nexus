/**
 * Abandoned direct uploads (server/platform/uploadSweep.ts) on a throwaway
 * Postgres: only intents older than 24 h are swept, the storage delete runs
 * before the rows go, and a failing storage delete keeps the rows for the
 * next run.
 */
import { it, expect, beforeAll, afterAll, vi } from 'vitest'
import { pgDescribe, createTestDb, type Query, type TestDb } from './pgHarness'
import type { SupabaseStorage } from '../../../server/platform/storage'

const ORG = '00000000-0000-0000-0000-000000000001'
let db: TestDb
let q: Query

pgDescribe('upload intent sweep (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('sweep')
    q = db.q
  }, 240_000)
  afterAll(async () => {
    await db.close()
  })

  it('removes objects of expired intents only, then their rows', async () => {
    const { getDb } = await import('../../../server/platform/db')
    const { recordUploadIntent, clearUploadIntent, sweepUploadIntents } =
      await import('../../../server/platform/uploadSweep')
    const sql = getDb()
    for (const p of ['org/a/old-1', 'org/a/old-2', 'org/a/fresh', 'org/a/confirmed']) {
      await recordUploadIntent(sql, { bucket: 'evidence', path: p, orgId: ORG, userId: null })
    }
    await q(
      `UPDATE storage_upload_intents SET created_at = now() - interval '25 hours' WHERE object_path <> 'org/a/fresh'`,
    )
    await clearUploadIntent(sql, 'org/a/confirmed')

    const remove = vi.fn(async () => {})
    const stats = await sweepUploadIntents(sql, { remove } as unknown as SupabaseStorage)
    expect(stats).toEqual({ expired: 2, removed: 2, failedBatches: 0 })
    expect(remove).toHaveBeenCalledWith('evidence', expect.arrayContaining(['org/a/old-1', 'org/a/old-2']))
    const left = await q(`SELECT object_path FROM storage_upload_intents ORDER BY object_path`)
    expect(left.map((r) => r.object_path)).toEqual(['org/a/fresh'])
  })

  it('keeps the rows when storage refuses the delete', async () => {
    const { getDb } = await import('../../../server/platform/db')
    const { sweepUploadIntents } = await import('../../../server/platform/uploadSweep')
    await q(`UPDATE storage_upload_intents SET created_at = now() - interval '2 days'`)
    const remove = vi.fn(async () => {
      throw new Error('storage down')
    })
    const stats = await sweepUploadIntents(getDb(), { remove } as unknown as SupabaseStorage)
    expect(stats).toMatchObject({ expired: 1, removed: 0, failedBatches: 1 })
    expect(await q(`SELECT 1 FROM storage_upload_intents`)).toHaveLength(1)
  })
})
