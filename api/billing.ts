import { route, created } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { isPublicDemo } from '../server/auth/principal.js'
import { loadSubscription } from '../server/tenancy/subscription.js'
import { openRequestOf } from '../server/tenancy/fullPlatform.js'
import { publicSubscription, requestFullPlatform } from '../server/billing/service.js'
import { fullPlatformRequestBody, type BillingViewDto } from '../shared/contracts/billing.js'

/**
 * /api/billing — the organisation's trial and its request for the full platform
 * (the SPA's /settings/workspace-access). No prices and no plan tiers here:
 * clients see "trial, N days left" and one action, "Request full platform".
 *
 *   GET   (any member)  → { subscription, openRequest | null, canRequest }
 *   POST  (admin.org)   { seats?, message?, contactPhone? }
 *                       → 201 { request, subscription, salesNotified, confirmationSent }
 *                         409 `request_open` when a request is already open,
 *                         409 `already_full` when the org already has the full platform,
 *                         403 `session_required` for API keys and Nexus staff.
 *
 * POST works on a read-only (expired-trial) organisation: it is the way out
 * (server/auth/principal.ts READ_ONLY_ALLOWLIST). Saving the request is what counts; the
 * sales alert (SALES_NOTIFY_EMAIL) and the requester's confirmation are
 * best-effort, and the operator console lists every request regardless.
 */
export default route({ auth: 'session' })
  .get({
    handler: async (ctx): Promise<BillingViewDto> => {
      const [subscription, openRequest] = await Promise.all([
        loadSubscription(ctx.db, ctx.orgId),
        openRequestOf(ctx.db, ctx.orgId),
      ])
      if (!subscription) throw httpError.notFound()
      // Nobody requests the full platform for the shared public demo (403 demo_read_only).
      const canRequest = ctx.can('admin.org') && !isPublicDemo(ctx.principal)
      return { subscription: publicSubscription(subscription), openRequest, canRequest }
    },
  })
  .post({
    permission: 'admin.org',
    apiKeys: false,
    body: fullPlatformRequestBody,
    handler: async (ctx) => {
      if (!ctx.userId || ctx.principal.roleSlugs.has('platform_operator')) throw httpError.forbidden('session_required')
      return created(
        await requestFullPlatform(ctx.db, { orgId: ctx.orgId, userId: ctx.userId, input: ctx.body, req: ctx.req }),
      )
    },
  })
