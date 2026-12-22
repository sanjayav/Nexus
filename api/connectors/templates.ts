import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { q } from '../../server/http/validate.js'
import { listTemplates } from '../../server/connectors/repo.js'

/** GET /api/connectors/templates[?source=&scope=] — the import template catalogue. */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'data.view',
  query: z.object({ source: q.string(100).optional(), scope: q.int(1, 3).optional() }),
  handler: (ctx) => listTemplates(ctx.sql, { source: ctx.query.source, scope: ctx.query.scope }),
})
