/**
 * /api/platform/tenants — the platform console (Nexus staff only). Views and
 * actions: server/platform/tenants/registry.ts.
 *
 *   GET  [?view=meta | audit | support][&id=]     (no view: the list, or one tenant with ?id=)
 *   POST                                         provision a tenant
 *   POST ?id=&action=suspend | reactivate | resend-invite | request-support | extend-trial | convert-to-full
 */
import { route } from '../../server/http/route.js'
import { dispatch } from '../../server/http/registry.js'
import { tenantActions, tenantViews } from '../../server/platform/tenants/registry.js'

const param = (v: unknown): string => {
  const x = Array.isArray(v) ? (v as unknown[])[0] : v
  return typeof x === 'string' ? x : ''
}

export default route({ auth: 'operator' })
  .get({
    handler: (ctx) => {
      const q = ctx.req.query
      const view = param(q.view) || ('id' in q ? 'detail' : 'list')
      return dispatch(tenantViews, ctx, { ...q, view }, 'view')
    },
  })
  .post({
    handler: (ctx) => {
      const q = ctx.req.query
      const body = (ctx.req.body ?? {}) as Record<string, unknown>
      // A POST without ?id= provisions; with one it names an action on that tenant.
      const action = 'id' in q ? param(q.action) : 'provision'
      return dispatch(tenantActions, ctx, { ...body, id: q.id, action }, 'action')
    },
  })
