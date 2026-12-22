/**
 * /api/workflow — questionnaire tree, evidence files, approved values and
 * assignment history for the ONE collection pipeline (registries in
 * server/workflow/registry.ts; transitions live in /api/org update-assignment).
 *
 * GET  ?view=tree | historical
 *      ?view=evidence&assignment_id=      files on an assignment (scope-checked)
 *      ?view=evidence-link&evidence_id=   { url, expires_in }: a 60-second link that opens the file
 *      ?view=evidence-file&evidence_id=[&ticket=]  the file (bearer, or the ticket from evidence-link)
 *      ?view=approved-values&period_id=[&entity_id=][&question_id=|&framework_id=&gri_code=]
 *      ?view=approval&id=                 one cited approval (current or superseded)
 *      ?view=assignment-history&id=       transitions, approvals, reminders
 *      (no view)                          legacy workflow_tasks list
 * POST upload-evidence | evidence-upload-url | confirm-evidence-upload | remove-evidence
 *      (no action)                        legacy workflow_tasks create
 *
 * The ticketed evidence-file opens in a new tab, which sends no bearer, so one
 * URL serves a public entry and signed-in ones: the route is `auth: 'public'`
 * and everything except a ticketed download authenticates first (orgSession —
 * the kernel's session semantics, session JWT only).
 *
 * The parallel data_value submit → review → approve → publish path was
 * retired (M8): its views and actions answer 410 workflow_retired so an old
 * client fails loudly instead of writing figures no report reads.
 */
import { route } from '../../server/http/route.js'
import { dispatch } from '../../server/http/registry.js'
import { httpError } from '../../server/http/errors.js'
import { orgSession as signedIn } from '../../server/http/session.js'
import {
  publicWorkflowViews,
  workflowActions,
  workflowViews,
  type PublicWorkflowContext,
} from '../../server/workflow/registry.js'
import { RETIRED_WORKFLOW_ACTIONS, RETIRED_WORKFLOW_VIEWS } from '../../shared/contracts/workflow.js'

const firstOf = (v: unknown): string => {
  const x = Array.isArray(v) ? (v as unknown[])[0] : v
  return typeof x === 'string' ? x : ''
}
const retired = () => httpError.gone('workflow_retired')

export default route({ auth: 'public' })
  .get({
    handler: async (ctx) => {
      const query = ctx.req.query
      const view = firstOf(query.view)
      if (view === 'evidence-file' && firstOf(query.ticket)) {
        return dispatch<PublicWorkflowContext>(publicWorkflowViews, ctx, query, 'view')
      }
      // Retired views still authenticate first: an anonymous or revoked caller gets 401, not 410.
      const session = await signedIn(ctx)
      if ((RETIRED_WORKFLOW_VIEWS as readonly string[]).includes(view)) throw retired()
      return dispatch(workflowViews, session, { ...query, view: view || 'tasks' }, 'view')
    },
  })
  .post({
    handler: async (ctx) => {
      const body = (ctx.req.body ?? {}) as Record<string, unknown>
      const action = typeof body.action === 'string' ? body.action : ''
      const session = await signedIn(ctx)
      if ((RETIRED_WORKFLOW_ACTIONS as readonly string[]).includes(action)) throw retired()
      return dispatch(workflowActions, session, { ...body, action: action || 'create-task' }, 'action')
    },
  })
