import { z } from 'zod'
import { route, created } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { q, uuid } from '../server/http/validate.js'
import { listInvitations } from '../server/invitations/tokens.js'
import { createInvitations, resendInvitation, revokeInvitation } from '../server/invitations/service.js'

/**
 * /api/invitations — tenant admins invite people (admin.users).
 *
 *   GET                         → every invitation of the org, with computed status
 *   POST {invitations:[…]}      → create 1–50 invitations (all-or-nothing); 10 / hour per org, 5 / 10 min per person
 *   POST ?action=resend&id=     → new token + expiry, re-send (pending / expired only); 60 / hour per org
 *   POST ?action=revoke&id=     → revoke (pending / expired only)
 */
const inviteRow = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  name: z.string().trim().min(1).max(200),
  roleId: uuid,
  entityId: uuid.nullable().optional(),
  locale: z.enum(['en', 'zh']).nullable().optional(),
})
const createSchema = z.object({ invitations: z.array(inviteRow).min(1).max(50) })

export default route({ auth: 'session', permission: 'admin.users' })
  .get({ handler: (ctx) => listInvitations(ctx.db, ctx.orgId) })
  .post({
    query: z.object({ action: q.enum(['resend', 'revoke']).optional(), id: q.uuid().optional() }),
    handler: async (ctx) => {
      const actor = { principal: ctx.principal, req: ctx.req }
      const { action, id } = ctx.query
      if (action) {
        if (!id) throw httpError.badRequest('invitation_id_required')
        if (action === 'revoke') return revokeInvitation(ctx.db, actor, id)
        await ctx.rateLimit({ key: `invitations:resend:org:${ctx.orgId}`, windowSeconds: 3600, max: 60 })
        return resendInvitation(ctx.db, actor, id)
      }
      const body = createSchema.parse(ctx.req.body ?? {})
      // Invitation e-mail is capped per organisation and per person: no bulk
      // address probing and no relay for unsolicited mail.
      await ctx.rateLimit({ key: `invitations:create:org:${ctx.orgId}`, windowSeconds: 3600, max: 10 })
      await ctx.rateLimit({ key: `invitations:create:user:${ctx.principal.sub}`, windowSeconds: 600, max: 5 })
      return created(await createInvitations(ctx.db, actor, body.invitations))
    },
  })
