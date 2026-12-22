/**
 * POST /api/connectors/sync
 *
 * Body: { connectionId, fromDate?, toDate?, providerOptions? }
 *
 * Triggers a live sync: looks up the connection, decrypts the stored
 * credentials, calls into the adapter, then persists the returned SyncRows
 * into activity_data. The whole thing runs synchronously within the request
 * (Vercel serverless 30s budget) — heavy syncs should be batched server-side
 * by the adapter (e.g. SAP $top=1000).
 *
 * Idempotency: each (provider, external_id, period) we insert is upserted
 * via ON CONFLICT on (org_id, period_year, period_month, scope, category,
 * facility_id, source_external_id). Re-running sync over the same window
 * does not duplicate rows.
 *
 * Gated `data.upload`. A provider failure answers 502 `connector_sync_failed`
 * (with the run id); the run and connection record a safe message only —
 * provider bodies and exception text go to the log.
 */
import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import { log, describeError } from '../../server/http/log.js'
import { isoDate, uuid } from '../../server/http/validate.js'
import { decrypt } from '../../server/platform/crypto.js'
import { getConnector } from '../../server/connectors/registry.js'
import {
  completeSync,
  failSync,
  findConnectionWithSecrets,
  insertSyncedActivity,
  startSyncRun,
  type ConnectionSecretsRow,
} from '../../server/connectors/repo.js'
import {
  safeConnectorMessage,
  type ConnectorConnection,
  type DecryptedCredentials,
  type SyncOptions,
  type SyncRow,
} from '../../server/connectors/index.js'

const body = z.object({
  connectionId: uuid,
  fromDate: isoDate.optional(),
  toDate: isoDate.optional(),
  providerOptions: z.record(z.string(), z.unknown()).optional(),
})

const INSERT_FAILED = 'Row could not be saved.'

/** Stored credentials: the JSON blob, then OAuth tokens on their own columns. */
function decryptCredentials(conn: ConnectionSecretsRow): DecryptedCredentials {
  let credentials: DecryptedCredentials = {}
  if (conn.credentials_enc) {
    const raw = decrypt(conn.credentials_enc)
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') credentials = { ...(parsed as DecryptedCredentials) }
    } catch {
      // Not a JSON blob (OAuth connections store '{}' or nothing useful here).
    }
  }
  if (conn.oauth_access_token_enc) credentials.accessToken = decrypt(conn.oauth_access_token_enc)
  if (conn.oauth_refresh_token_enc) credentials.refreshToken = decrypt(conn.oauth_refresh_token_enc)
  return credentials
}

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'data.upload',
  body,
  handler: async (ctx) => {
    const sql = ctx.sql
    const input = ctx.body

    const conn = await findConnectionWithSecrets(sql, ctx.orgId, input.connectionId)
    if (!conn) throw httpError.notFound('connection_not_found')

    const adapter = getConnector(conn.provider)
    if (!adapter) throw httpError.notFound('connector_not_available', { params: { provider: conn.provider } })

    let credentials: DecryptedCredentials
    try {
      credentials = decryptCredentials(conn)
    } catch (err) {
      throw new AppError(409, 'connector_reauthorize', {
        log: `credential decrypt failed: ${describeError(err).error}`,
      })
    }

    const connection: ConnectorConnection = {
      id: conn.id,
      orgId: conn.org_id,
      provider: conn.provider,
      displayName: conn.display_name,
      authType: conn.auth_type,
      baseUrl: conn.instance_url ?? conn.base_url,
      scopes: Array.isArray(conn.scopes) ? conn.scopes.map(String) : [],
      credentials,
    }

    // Open a sync_run row so the UI can show "running" while we work.
    const runId = await startSyncRun(sql, ctx.orgId, conn.id)
    if (!runId) throw new AppError(500, 'server_error', { log: 'connector_sync_runs insert returned no id' })

    const opts: SyncOptions = {
      fromDate: input.fromDate,
      toDate: input.toDate,
      providerOptions: input.providerOptions ?? {},
    }

    let syncRows: SyncRow[] = []
    let fetched = 0
    let failed = 0
    const errors: { row: number | string; error: string }[] = []

    try {
      const { rows: out, result } = await adapter.fetchData(sql, connection, opts)
      syncRows = out
      fetched = result.rowsFetched
      failed = result.rowsFailed
      errors.push(...result.errors)
    } catch (err) {
      const msg = safeConnectorMessage(err, { provider: conn.provider })
      await failSync(sql, runId, conn.id, msg)
      throw httpError.badGateway('connector_sync_failed', { details: { runId } })
    }

    // Persist into activity_data. source_external_id = provider:rowId so
    // providers can co-exist; re-running a window replays the same ids and the
    // partial UNIQUE index on (org_id, source_external_id) dedupes.
    let imported = 0
    for (const [i, r] of syncRows.entries()) {
      const extId = `${conn.provider}:${r.rowId ?? i}`
      try {
        await insertSyncedActivity(sql, {
          orgId: conn.org_id,
          periodYear: r.periodYear,
          periodMonth: r.periodMonth,
          scope: r.scope,
          category: r.category,
          subcategory: r.subcategory,
          fuelType: r.fuelType,
          facilityCode: r.facilityCode,
          activityValue: r.activityValue,
          activityUnit: r.activityUnit,
          externalId: extId,
          notes: (r.notes ?? '') + ` [src=${extId}]`,
        })
        imported++
      } catch (err) {
        failed++
        log.warn('connector_row_insert_failed', {
          requestId: ctx.requestId,
          provider: conn.provider,
          row: r.rowId ?? i,
          ...describeError(err),
        })
        errors.push({ row: r.rowId ?? i, error: INSERT_FAILED })
      }
    }

    await completeSync(sql, { runId, connectionId: conn.id, fetched, imported, failed, errors: errors.slice(0, 50) })

    return {
      runId,
      rowsFetched: fetched,
      rowsImported: imported,
      rowsFailed: failed,
      errors: errors.slice(0, 50),
    }
  },
})
