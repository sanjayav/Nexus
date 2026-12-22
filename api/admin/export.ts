import type { VercelResponse } from '@vercel/node'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { contentDisposition } from '../../server/http/download.js'
import { log, describeError } from '../../server/http/log.js'
import type { Sql } from '../../server/platform/db.js'
import { createZip } from '../../server/export/zip.js'
import { EXPORT_TABLES, exportOrganisation, type ExportOrgRow } from '../../server/admin/repo.js'

/**
 * GET /api/admin/export (admin.org)
 *
 * Streams a zip with every org-scoped row a tenant admin is entitled to
 * export under GDPR Art. 20 (right to data portability). Authentication
 * material (password hashes, MFA secrets, SCIM / API key hashes) is never
 * selected. Allowed while an expired trial is read-only (it is a GET).
 *
 * Cap: 100,000 rows per table.
 */
const ROW_CAP = 100_000
const SCHEMA_VERSION = '2026-05-export-v1'

export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'admin.org',
  handler: async (ctx) => {
    const org = await exportOrganisation(ctx.db, ctx.orgId)
    if (!org) throw httpError.notFound('organisation_not_found')
    const generatedAt = new Date().toISOString()
    const filename = `export_${org.slug || org.id}_${generatedAt.replace(/[:.]/g, '-')}.zip`
    return ctx.send.stream((res) =>
      writeExport(res, { db: ctx.db, sql: ctx.sql }, ctx.requestId, org, generatedAt, filename),
    )
  },
})

/** Logged per table: a missing table in an older database exports [] instead of failing the archive. */
function tableFailed(requestId: string, table: string) {
  return (e: unknown): unknown[] => {
    log.warn('export table skipped', { requestId, table, ...describeError(e) })
    return []
  }
}

async function writeExport(
  res: VercelResponse,
  dbs: { db: Sql; sql: Sql },
  requestId: string,
  org: ExportOrgRow,
  generatedAt: string,
  filename: string,
): Promise<void> {
  const orgId = org.id
  // dbs.db is the control plane (users, audit log); dbs.sql the region database (tenant data).
  res.setHeader('Content-Type', 'application/zip')
  res.setHeader('Content-Disposition', contentDisposition(filename))
  res.setHeader('Cache-Control', 'no-store')
  res.status(200)

  const zip = createZip(6)
  zip.on('warning', (e) => {
    if (e.code !== 'ENOENT') log.warn('export zip warning', { requestId, ...describeError(e) })
  })
  zip.on('error', (e) => {
    log.error('export zip error', { requestId, ...describeError(e) })
    try {
      res.end()
    } catch {
      /* already closed */
    }
  })
  zip.pipe(res)

  const append = (name: string, payload: unknown) => {
    zip.append(JSON.stringify(payload, null, 2), { name })
  }

  try {
    append('manifest.json', {
      org: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        industry: org.industry,
        country: org.country,
        region: org.region,
        created_at: org.created_at,
      },
      generated_at: generatedAt,
      schema_version: SCHEMA_VERSION,
      row_cap_per_table: ROW_CAP,
      notes: 'Excludes password_hash, MFA secrets, SCIM token hashes, API key hashes.',
    })

    // One JSON file per table (server/admin/repo.ts EXPORT_TABLES), in order.
    for (const table of EXPORT_TABLES) {
      const rows = await table.read(dbs, orgId, ROW_CAP).catch(tableFailed(requestId, table.name))
      append(`${table.name}.json`, rows)
    }

    await zip.finalize()
  } catch (err) {
    // Headers are already sent: the client sees a truncated archive; the log has the cause.
    log.error('export failed', { requestId, ...describeError(err) })
    try {
      zip.abort()
    } catch {
      /* already finished */
    }
    try {
      res.end()
    } catch {
      /* already closed */
    }
  }
}
