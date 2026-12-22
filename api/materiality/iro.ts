import { route } from '../../server/http/route.js'
import { loadMateriality, addIro, iroSchema } from '../../server/materiality/service.js'

/** POST /api/materiality/iro — add an impact / risk / opportunity to a topic (admin.org). GET lists the assessment. */
export default route({ auth: 'session' })
  .get({ handler: (ctx) => loadMateriality(ctx.sql, ctx.orgId) })
  .post({ permission: 'admin.org', body: iroSchema, handler: (ctx) => addIro(ctx.sql, ctx.orgId, ctx.body) })
