import { route } from '../../server/http/route.js'
import { loadMateriality, finalizeMateriality } from '../../server/materiality/service.js'

/** POST /api/materiality/finalize — compute the material / not-material verdict for every topic (admin.org). GET lists the assessment. */
export default route({ auth: 'session' })
  .get({ handler: (ctx) => loadMateriality(ctx.sql, ctx.orgId) })
  .post({ permission: 'admin.org', handler: (ctx) => finalizeMateriality(ctx.sql, ctx.orgId) })
