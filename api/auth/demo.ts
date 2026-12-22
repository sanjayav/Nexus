import { route } from '../../server/http/route.js'
import { issueDemoSession, publicDemo } from '../../server/auth/demo.js'
import { demoSignInBody, type PublicDemoDto } from '../../shared/contracts/auth.js'

/**
 * The public demo (server/auth/demo.ts; contract in shared/contracts/auth.ts).
 *
 *   GET  /api/auth/demo           → { enabled, personas: [{ id, name, role, roleLabel }] }
 *   POST /api/auth/demo {userId}  → { token, expiresAt, user }: a 2-hour, read-only
 *                                   session for that persona of the demo organisation.
 *                                   404 demo_unavailable · 404 demo_persona_not_found.
 *
 * No password is involved and none ships to the browser. Every session in
 * the demo organisation is read-only (403 demo_read_only on writes).
 */
export default route({ auth: 'public' })
  .get({
    rateLimit: (ctx) => ({ key: `demo-list:ip:${ctx.ip}`, windowSeconds: 60, max: 60 }),
    handler: (ctx): Promise<PublicDemoDto> => publicDemo(ctx.db, ctx.locale),
  })
  .post({
    body: demoSignInBody,
    rateLimit: (ctx) => ({ key: `demo:ip:${ctx.ip}`, windowSeconds: 600, max: 20, failClosed: true }),
    handler: (ctx) => issueDemoSession(ctx.db, ctx.body.userId, ctx.requestId),
  })
