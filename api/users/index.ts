import { z } from 'zod'
import { route, created } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { q } from '../../server/http/validate.js'
import { PASSWORD_RULES } from '../../shared/signup.js'
import {
  createUser,
  deactivateUser,
  listUsers,
  loadPreferences,
  savePreferences,
  updateUser,
} from '../../server/users/service.js'

/**
 * /api/users — organisation users.
 *   GET  /api/users                         → directory (any member; created_at / last_login only with admin.users)
 *   GET  /api/users?action=preferences      → caller's notification preferences
 *   POST /api/users?action=preferences {…}  → upsert caller's preferences (PUT too)
 *   POST /api/users                         → create with a password (admin.users; SCIM /
 *                                             service accounts — people are invited via /api/invitations)
 *   PUT  /api/users?id=<uuid>               → update name / isActive / roleIds (admin.users)
 *   DELETE /api/users?id=<uuid>             → deactivate (admin.users)
 */
const createUserSchema = z.object({
  email: z.string().email().max(320),
  name: z.string().min(1).max(200).optional(),
  password: z.string().min(PASSWORD_RULES.min).max(PASSWORD_RULES.max).optional(),
  roleId: z.string().uuid().optional(),
})
const updateUserSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  isActive: z.boolean().optional(),
  roleIds: z.array(z.string().uuid()).optional(),
})
const prefSchema = z.object({
  email_on_assignment: z.boolean().optional(),
  email_on_review_request: z.boolean().optional(),
  email_on_anomaly: z.boolean().optional(),
  digest_frequency: z.enum(['none', 'daily', 'weekly']).optional(),
})
const actionQuery = z.object({ action: q.string(40).optional() })
const idQuery = z.object({ id: q.uuid().optional() })

const isPreferences = (action: string | undefined) => action === 'preferences'
const requireId = (id: string | undefined): string => {
  if (!id) throw httpError.badRequest('user_id_required')
  return id
}

export default route({ auth: 'session' })
  .get({
    query: actionQuery,
    handler: async (ctx) =>
      isPreferences(ctx.query.action)
        ? loadPreferences(ctx.db, ctx.principal.sub)
        : listUsers(ctx.db, ctx.orgId, { full: ctx.can('admin.users') }),
  })
  .post({
    query: actionQuery,
    handler: async (ctx) => {
      if (isPreferences(ctx.query.action)) {
        if (!ctx.userId) throw httpError.forbidden('person_only')
        return savePreferences(ctx.db, ctx.userId, prefSchema.parse(ctx.req.body ?? {}))
      }
      if (!ctx.can('admin.users')) throw httpError.forbidden('forbidden', { details: { required: ['admin.users'] } })
      const body = createUserSchema.parse(ctx.req.body ?? {})
      await ctx.rateLimit({ key: `users:create:org:${ctx.orgId}`, windowSeconds: 3600, max: 30 })
      return created(await createUser(ctx.db, { principal: ctx.principal, ip: ctx.ip }, body))
    },
  })
  .on(['PUT', 'PATCH'], {
    query: z.object({ id: q.uuid().optional(), action: q.string(40).optional() }),
    handler: async (ctx) => {
      if (isPreferences(ctx.query.action)) {
        if (!ctx.userId) throw httpError.forbidden('person_only')
        return savePreferences(ctx.db, ctx.userId, prefSchema.parse(ctx.req.body ?? {}))
      }
      if (!ctx.can('admin.users')) throw httpError.forbidden('forbidden', { details: { required: ['admin.users'] } })
      const id = requireId(ctx.query.id)
      return updateUser(
        ctx.db,
        { principal: ctx.principal, ip: ctx.ip },
        id,
        updateUserSchema.parse(ctx.req.body ?? {}),
      )
    },
  })
  .delete({
    permission: 'admin.users',
    query: idQuery,
    handler: async (ctx) => {
      await deactivateUser(ctx.db, { principal: ctx.principal, ip: ctx.ip }, requireId(ctx.query.id))
      return { ok: true }
    },
  })
