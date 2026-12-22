import { z } from 'zod'
import { route } from '../../server/http/route.js'
import { AppError } from '../../server/http/errors.js'
import { getWorkOS } from '../../server/auth/sso.js'
import {
  deleteSsoConnection,
  ssoConnectionClaimedElsewhere,
  ssoConnectionOfOrg,
  upsertSsoConnection,
} from '../../server/auth/repo.js'

/**
 * The organisation's WorkOS SSO connection (admin.org).
 *
 *   GET          /api/admin/sso → { connection | null, workosConfigured }
 *   POST | PUT   /api/admin/sso → { connection }  upsert · 409 sso_connection_taken
 *                (the connection id or domain belongs to another organisation)
 *   DELETE       /api/admin/sso → { ok }
 */
const upsertSchema = z.object({
  connectionId: z.string().min(1).max(200),
  domain: z.string().min(1).max(255).optional(),
  autoProvision: z.boolean().optional(),
  defaultRoleSlug: z.string().min(1).max(80).optional(),
  isActive: z.boolean().optional(),
})

export default route({ auth: 'session', permission: 'admin.org' })
  .get({
    handler: async (ctx) => {
      const connection = await ssoConnectionOfOrg(ctx.db, ctx.orgId)
      return { connection, workosConfigured: getWorkOS() !== null }
    },
  })
  .on(['POST', 'PUT'], {
    body: upsertSchema,
    handler: async (ctx) => {
      // Nothing to connect to without WorkOS credentials.
      if (!getWorkOS()) throw new AppError(503, 'sso_not_configured', { log: 'WORKOS_API_KEY unset' })
      const b = ctx.body
      const domain = b.domain?.toLowerCase().trim() || null
      if (await ssoConnectionClaimedElsewhere(ctx.db, ctx.orgId, b.connectionId, domain)) {
        throw new AppError(409, 'sso_connection_taken')
      }
      const connection = await upsertSsoConnection(ctx.db, ctx.orgId, {
        connectionId: b.connectionId,
        domain,
        isActive: b.isActive ?? true,
        autoProvision: b.autoProvision ?? true,
        defaultRoleSlug: b.defaultRoleSlug ?? 'viewer',
      })
      return { connection }
    },
  })
  .delete({
    handler: async (ctx) => {
      await deleteSsoConnection(ctx.db, ctx.orgId)
      return { ok: true }
    },
  })
