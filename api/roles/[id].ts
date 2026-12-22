import { z } from 'zod'
import { route } from '../../server/http/route.js'
import { q, uuid } from '../../server/http/validate.js'
import { deleteRole, updateRole } from '../../server/roles/service.js'

/**
 * /api/roles/:id (admin.roles)
 *   PUT / PATCH { name?, description?, permissionIds? } → { ok: true }
 *     System roles: description only (403 system_role otherwise).
 *   DELETE → { ok: true } (custom roles only)
 */
const idQuery = z.object({ id: q.uuid() })
const updateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  permissionIds: z.array(uuid).max(500).optional(),
})

export default route({ auth: 'session', permission: 'admin.roles' })
  .on(['PUT', 'PATCH'], {
    query: idQuery,
    body: updateSchema,
    handler: (ctx) => updateRole(ctx.db, { principal: ctx.principal, ip: ctx.ip }, ctx.query.id, ctx.body),
  })
  .delete({ query: idQuery, handler: (ctx) => deleteRole(ctx.db, ctx.principal, ctx.query.id) })
