/**
 * /api/reports — the report lifecycle (M9–M11) and every published output.
 *
 * Public (no session; token-gated) — server/reports/public.ts:
 *   GET ?view=verify&token=        recompute and check a published report's hashes (QR-code target)
 *   GET ?view=public&token=        a published report behind a share link (optional password)
 *
 * Signed in (session JWT, no API keys) — server/reports/views.ts, server/reports/actions.ts:
 *   GET ?view=list | detail&id | people | sources&id | preview&id | version&id&version_id
 *       | version-pdf&id&version_id | artifacts | artifact-pdf&id | artifact-docx&id
 *       | impact&assignment_id | history&id
 *   POST { action, … }  create, update-settings, assign-section, acquire-lock, release-lock,
 *       save-section, accept-value, submit-section, return-section, finalise-section,
 *       reopen-section, start-read-through, return-to-drafting, mark-read, freeze,
 *       withdraw, sign, record-resolution, lock, publish, create-share-link, revoke-share-link
 *
 * One URL serves both, so the route is `auth: 'public'`: the public views are
 * dispatched as they are, everything else authenticates first (orgSession —
 * the kernel's session semantics) and is dispatched with per-entry permissions.
 *
 * Errors: `{ error, code, failures? }` — `failures` lists the gates that refused
 * (shared/reports/lifecycle.ts), so the UI can name each blocker.
 */
import { route } from '../../server/http/route.js'
import { dispatch } from '../../server/http/registry.js'
import { orgSession as signedIn } from '../../server/http/session.js'
import { publicReportViews, type PublicDispatchContext } from '../../server/reports/public.js'
import { reportViews } from '../../server/reports/views.js'
import { reportActions } from '../../server/reports/actions.js'
import { PUBLIC_REPORT_VIEWS } from '../../shared/contracts/reports.js'

const isPublicView = (view: unknown): boolean =>
  (PUBLIC_REPORT_VIEWS as readonly unknown[]).includes(Array.isArray(view) ? view[0] : view)

export default route({ auth: 'public' })
  .get({
    handler: async (ctx) =>
      isPublicView(ctx.req.query.view)
        ? dispatch<PublicDispatchContext>(publicReportViews, ctx, ctx.req.query, 'view')
        : dispatch(reportViews, await signedIn(ctx), ctx.req.query, 'view'),
  })
  .post({
    handler: async (ctx) => dispatch(reportActions, await signedIn(ctx), ctx.req.body, 'action'),
  })
