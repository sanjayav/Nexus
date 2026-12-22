import { route } from '../server/http/route.js'
import { dispatch } from '../server/http/registry.js'
import { respond, setupActions } from '../server/setup/checklist.js'

/**
 * /api/setup-checklist — the ONE tenant setup flow (admin.org).
 *
 *   GET                       → checklist state (server/setup/state.ts) + frameworks this org may enable
 *   POST {action:'profile'}   → organisation profile (统一社会信用代码 / 证券代码 / consolidation method)
 *   POST {action:'period'}    → reporting year, dates, deadline and frameworks (one period per framework)
 *   POST {action:'confirm-roles'}
 *   POST {action:'kickoff'}   → re-checks every gate, opens the periods, notifies contributors
 */
export default route({ auth: 'session', permission: 'admin.org' })
  .get({ handler: (ctx) => respond(ctx) })
  .post({ handler: (ctx) => dispatch(setupActions, ctx, ctx.req.body, 'action') })
