import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { uuid } from '../../server/http/validate.js'
import { acceptEfMatch } from '../../server/ai/repo.js'

/**
 * POST /api/ai/accept-ef-match — marks an ai_ef_matches row as accepted by
 * the caller. Every "Use this EF" click in the Scope 3 calculator calls this,
 * so AI match quality (precision@1, acceptance rate per category) can be
 * scored over time. Gated `calculators.edit`.
 */
const body = z.object({ matchId: uuid })

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'calculators.edit',
  body,
  handler: async (ctx) => {
    const row = await acceptEfMatch(ctx.sql, ctx.orgId, ctx.body.matchId, ctx.userId)
    if (!row) throw httpError.notFound('ai_match_not_found')
    return { ok: true, id: row.id, acceptedAt: row.accepted_at }
  },
})
