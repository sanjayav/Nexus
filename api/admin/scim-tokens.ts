import crypto from 'node:crypto'
import { z } from 'zod'
import { route, created } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { q } from '../../server/http/validate.js'
import {
  deactivateScimToken,
  insertScimToken,
  listScimTokens,
  orgRoleExists,
  type ScimTokenRow,
} from '../../server/admin/repo.js'

/**
 * SCIM provisioning tokens (admin.users).
 *
 *   GET    /api/admin/scim-tokens            → tokens (no secrets)
 *   POST   /api/admin/scim-tokens            → 201 { token, …, warning }  { defaultRoleSlug? }
 *   DELETE /api/admin/scim-tokens?id=<uuid>  → { ok } (deactivates)
 */
const present = (r: ScimTokenRow) => ({
  id: r.id,
  prefix: r.prefix,
  defaultRoleSlug: r.default_role_slug,
  isActive: r.is_active,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
})

export default route({ auth: 'session', permission: 'admin.users' })
  .get({
    handler: async (ctx) => {
      const rows = await listScimTokens(ctx.db, ctx.orgId)
      return rows.map(present)
    },
  })
  .post({
    body: z.object({ defaultRoleSlug: z.string().min(1).max(80).optional() }),
    handler: async (ctx) => {
      const defaultRoleSlug = ctx.body.defaultRoleSlug ?? 'viewer'
      // The default role must exist in this organisation.
      if (!(await orgRoleExists(ctx.db, ctx.orgId, defaultRoleSlug)))
        throw httpError.badRequest('role_not_found', { details: { role: defaultRoleSlug } })

      const raw = 'scim_' + crypto.randomBytes(32).toString('base64url')
      const hash = crypto.createHash('sha256').update(raw).digest('hex')
      const prefix = raw.slice(0, 12)

      const inserted = await insertScimToken(ctx.db, {
        orgId: ctx.orgId,
        tokenHash: hash,
        prefix,
        defaultRoleSlug,
        createdBy: ctx.principal.sub,
      })
      return created({ token: raw, ...present(inserted), warning: 'Copy this token now — it will not be shown again.' })
    },
  })
  .delete({
    query: z.object({ id: q.uuid() }),
    handler: async (ctx) => {
      await deactivateScimToken(ctx.db, ctx.orgId, ctx.query.id)
      return { ok: true }
    },
  })
