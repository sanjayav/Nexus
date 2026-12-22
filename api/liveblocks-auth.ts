import { defineRoute } from '../server/http/route.js'
import { AppError } from '../server/http/errors.js'
import { getLiveblocks, orgRoomPattern } from '../server/collab/liveblocks.js'
import { colorFor } from '../server/reports/color.js'

/**
 * Liveblocks JWT signer. Called by the browser client to obtain a short-lived
 * room token. Answers 503 `realtime_not_configured` when LIVEBLOCKS_SECRET_KEY
 * is unset, so the editor renders without realtime collaboration.
 *
 * Authorisation: the caller must hold `dashboard.view` (the broadest
 * authenticated-user permission); access is granted only to rooms that
 * match `nexus:<orgId>:*`, built from the session's organisation, so two
 * organisations can never share a room. A read-only session (expired trial,
 * public demo) gets READ_ACCESS: it sees the live document and presence but
 * cannot change room storage; everyone else gets FULL_ACCESS.
 *
 * User info forwarded to peers: `name`, `email`, `color` (already visible in
 * comment threads and audit logs).
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'dashboard.view',
  handler: async (ctx) => {
    let liveblocks: ReturnType<typeof getLiveblocks>
    try {
      liveblocks = getLiveblocks()
    } catch (err) {
      throw new AppError(503, 'realtime_not_configured', { log: err instanceof Error ? err.message : String(err) })
    }
    const t = ctx.principal
    const session = liveblocks.prepareSession(t.sub, {
      userInfo: { name: t.email.split('@')[0], email: t.email, color: colorFor(t.sub) },
    })
    session.allow(orgRoomPattern(t.org), t.readOnly ? session.READ_ACCESS : session.FULL_ACCESS)
    const { status, body } = await session.authorize()
    return ctx.send.raw(status, body, 'application/json')
  },
})
