import { z } from 'zod'
import { route, created } from '../../server/http/route.js'
import { uuid } from '../../server/http/validate.js'
import { createRole, listRoles } from '../../server/roles/service.js'

/**
 * /api/roles
 *   GET  → the organisation's roles with permissions and user counts (any member)
 *   POST { name, slug, description?, permissionIds? } → custom role (admin.roles)
 */
const createSchema = z.object({
  name: z.string().trim().min(1).max(200),
  slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,62}$/),
  description: z.string().max(2000).optional(),
  permissionIds: z.array(uuid).max(500).optional(),
})

export default route({ auth: 'session' })
  .get({ handler: (ctx) => listRoles(ctx.db, ctx.orgId) })
  .post({
    permission: 'admin.roles',
    body: createSchema,
    handler: async (ctx) => created(await createRole(ctx.db, ctx.principal, ctx.body)),
  })
