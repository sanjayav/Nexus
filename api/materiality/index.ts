import { route } from '../../server/http/route.js'
import { q, query } from '../../server/http/validate.js'
import { httpError } from '../../server/http/errors.js'
import {
  loadMateriality,
  upsertTopic,
  addIro,
  addStakeholder,
  finalizeMateriality,
  upsertTopicSchema,
  iroSchema,
  stakeholderSchema,
} from '../../server/materiality/service.js'

/**
 * Double materiality assessment.
 *
 *   GET  /api/materiality                → { topics, iros, stakeholders }   (any member)
 *   POST /api/materiality?action=<a>     permission admin.org; `action` may also be in the body
 *        ''|upsert|upsert-topic  topic upsert       → 200 { ok, id } (update) | 201 { ok, id } (insert)
 *        iro                     add an IRO         → 201 { ok, id }
 *        stakeholder             add a rating       → 201 { ok, id }
 *        finalize                compute verdicts   → { ok, count, topics }
 *
 * /api/materiality/{iro,stakeholder,finalize} are fixed-action aliases.
 */
const actionQuery = query({ action: q.string(40).optional() })

function bodyAction(body: unknown): string {
  if (body && typeof body === 'object' && 'action' in body) {
    const a = (body as { action?: unknown }).action
    if (typeof a === 'string') return a
  }
  return ''
}

export default route({ auth: 'session' })
  .get({ handler: (ctx) => loadMateriality(ctx.sql, ctx.orgId) })
  .post({
    permission: 'admin.org',
    query: actionQuery,
    handler: async (ctx) => {
      const action = (ctx.query.action ?? bodyAction(ctx.req.body)).toLowerCase()
      const body: unknown = ctx.req.body ?? {}
      switch (action) {
        case '':
        case 'upsert':
        case 'upsert-topic':
          return upsertTopic(ctx.sql, ctx.orgId, upsertTopicSchema.parse(body))
        case 'iro':
          return addIro(ctx.sql, ctx.orgId, iroSchema.parse(body))
        case 'stakeholder':
          return addStakeholder(ctx.sql, ctx.orgId, stakeholderSchema.parse(body))
        case 'finalize':
          return finalizeMateriality(ctx.sql, ctx.orgId)
        default:
          throw httpError.badRequest('unknown_action', { params: { action } })
      }
    },
  })
