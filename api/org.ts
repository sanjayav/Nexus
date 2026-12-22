/**
 * /api/org — organisation tree, membership, collection assignments, periods,
 * comments, notifications, materiality, assurance and anomalies.
 *
 *   GET  /api/org?view=<name>&…     → server/org/registry.ts orgViews
 *   POST /api/org {action, …}       → orgActions, or publicOrgActions
 *
 * The one URL serves a token-gated public action (the assurance provider's
 * statement upload), so the route is public and every other entry runs on
 * the session from orgSession(); each entry declares its permission and
 * schema (server/http/registry.ts).
 */
import { route } from '../server/http/route.js'
import type { PublicActionContext } from '../server/http/context.js'
import { dispatch } from '../server/http/registry.js'
import { inSessionLocale, orgSession } from '../server/http/session.js'
import { orgActions, orgViews, publicOrgActions } from '../server/org/registry.js'
import { VIEW } from '../server/org/kit.js'

function nameOf(input: unknown, key: 'action' | 'view'): string {
  if (!input || typeof input !== 'object') return ''
  const v = (input as Record<string, unknown>)[key]
  const first: unknown = Array.isArray(v) ? v[0] : v
  return typeof first === 'string' ? first : ''
}

const has = (registry: object, name: string) => Object.prototype.hasOwnProperty.call(registry, name)

export default route({ auth: 'public' })
  .get({
    handler: async (ctx) => {
      const s = await orgSession(ctx)
      return inSessionLocale(s, () => {
        // Callers without the base read right (e.g. a platform operator) learn nothing, not even which views exist.
        if (!has(orgViews, nameOf(ctx.req.query, 'view'))) s.requirePermission(VIEW)
        return dispatch(orgViews, s, ctx.req.query, 'view')
      })
    },
  })
  .post({
    handler: async (ctx) => {
      const body: unknown = ctx.req.body
      if (has(publicOrgActions, nameOf(body, 'action')))
        return dispatch<PublicActionContext>(publicOrgActions, ctx, body, 'action')
      const s = await orgSession(ctx)
      return inSessionLocale(s, () => dispatch(orgActions, s, body, 'action'))
    },
  })
