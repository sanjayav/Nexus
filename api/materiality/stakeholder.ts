import { route } from '../../server/http/route.js'
import { loadMateriality, addStakeholder, stakeholderSchema } from '../../server/materiality/service.js'

/** POST /api/materiality/stakeholder — record a stakeholder group's concern rating for a topic (admin.org). GET lists the assessment. */
export default route({ auth: 'session' })
  .get({ handler: (ctx) => loadMateriality(ctx.sql, ctx.orgId) })
  .post({
    permission: 'admin.org',
    body: stakeholderSchema,
    handler: (ctx) => addStakeholder(ctx.sql, ctx.orgId, ctx.body),
  })
