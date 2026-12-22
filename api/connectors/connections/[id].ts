/**
 * GET /api/connectors/connections/:id        — single connection + sync history
 * DELETE /api/connectors/connections/:id     — soft-disconnect (clears tokens)
 *
 * GET returns the connection metadata + last 20 sync runs so the per-connector
 * detail page can render with a single request.
 *
 * DELETE never destroys the row — it sets status='disabled' and nulls the
 * encrypted token columns. Keeping the row preserves the sync-history audit
 * trail and the unique (org_id, provider, display_name) slot.
 *
 * GET needs `data.view`; DELETE needs `data.upload`.
 */
import { route } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { q, query } from '../../../server/http/validate.js'
import { disableConnection, findConnection, recentSyncRuns } from '../../../server/connectors/repo.js'

const byId = query({ id: q.uuid() })

export default route({ auth: 'session' })
  .get({
    permission: 'data.view',
    query: byId,
    handler: async (ctx) => {
      const { id } = ctx.query
      const connection = await findConnection(ctx.sql, ctx.orgId, id)
      if (!connection) throw httpError.notFound('connection_not_found')

      const runs = await recentSyncRuns(ctx.sql, ctx.orgId, id)
      return { connection, runs }
    },
  })
  .delete({
    permission: 'data.upload',
    query: byId,
    handler: async (ctx) => {
      if (!(await disableConnection(ctx.sql, ctx.orgId, ctx.query.id))) throw httpError.notFound('connection_not_found')
      return { ok: true }
    },
  })
