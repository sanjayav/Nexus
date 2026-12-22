import crypto from 'node:crypto'
import { z } from 'zod'
import { route, created } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { q } from '../../server/http/validate.js'
import { deactivateApiKey, insertApiKey, listApiKeys, type ApiKeyRow } from '../../server/admin/repo.js'

/**
 * Organisation API keys (admin.users).
 *
 *   GET    /api/admin/api-keys            → { standardScopes, keys }
 *   POST   /api/admin/api-keys            → 201 { token, warning, key }  { name, scopes, expiresInDays? }
 *   DELETE /api/admin/api-keys?id=<uuid>  → { ok } (deactivates)
 *
 * Each scope is a platform permission, so the kernel authorises an API key
 * exactly like a signed-in user holding those permissions. Only a SHA-256 of
 * the token is stored; the token is shown once.
 */
const STANDARD_SCOPES = [
  'data.view',
  'data.upload',
  'data.approve',
  'reports.view',
  'reports.create',
  'analytics.view',
  'workflow.view',
] as const

const createSchema = z.object({
  name: z.string().min(1).max(120),
  scopes: z.array(z.enum(STANDARD_SCOPES)).min(1).max(STANDARD_SCOPES.length),
  expiresInDays: z.number().int().positive().max(3650).optional(),
})

function present(r: ApiKeyRow) {
  return {
    id: r.id,
    name: r.name,
    prefix: r.prefix,
    scopes: Array.isArray(r.scopes) ? r.scopes.filter((s): s is string => typeof s === 'string') : [],
    expiresAt: r.expires_at,
    lastUsedAt: r.last_used_at,
    isActive: r.is_active,
    createdAt: r.created_at,
  }
}

export default route({ auth: 'session', permission: 'admin.users' })
  .get({
    handler: async (ctx) => {
      const rows = await listApiKeys(ctx.db, ctx.orgId)
      return { standardScopes: STANDARD_SCOPES, keys: rows.map(present) }
    },
  })
  .post({
    body: createSchema,
    handler: async (ctx) => {
      // A key can never carry more than its creator holds.
      const scopes = [...new Set(ctx.body.scopes)]
      const beyond = scopes.filter((sc) => !ctx.can(sc))
      if (beyond.length) throw httpError.forbidden('permission_escalation', { details: { scopes: beyond } })

      const raw = 'aei_' + crypto.randomBytes(32).toString('base64url')
      const hash = crypto.createHash('sha256').update(raw).digest('hex')
      // "aei_" + the first 8 characters of the secret: identifies a key in the list without revealing it.
      const prefix = raw.slice(0, 'aei_'.length + 8)
      const expiresAt = ctx.body.expiresInDays
        ? new Date(Date.now() + ctx.body.expiresInDays * 86400_000).toISOString()
        : null

      const inserted = await insertApiKey(ctx.db, {
        orgId: ctx.orgId,
        name: ctx.body.name,
        tokenHash: hash,
        prefix,
        scopes,
        createdBy: ctx.userId,
        expiresAt,
      })
      return created({
        token: raw,
        // Machine-readable notice for API clients; the SPA shows its own localised text (apiKeys.reveal.warning).
        warning: 'Copy this token now — it will not be shown again. We store only a SHA-256 hash.',
        key: present(inserted),
      })
    },
  })
  .delete({
    query: z.object({ id: q.uuid() }),
    handler: async (ctx) => {
      await deactivateApiKey(ctx.db, ctx.orgId, ctx.query.id)
      return { ok: true }
    },
  })
