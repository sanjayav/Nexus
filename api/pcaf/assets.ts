import { route, created } from '../../server/http/route.js'
import { q, query } from '../../server/http/validate.js'
import { PCAF_ASSET_CLASSES } from '../../shared/calc/pcaf.js'
import { listAssets, createAsset, deleteAsset, pcafAssetSchema } from '../../server/pcaf/service.js'

/**
 * /api/pcaf/assets
 *   GET    ?year=2026[&asset_class=]  list holdings for the org + year (data.view)
 *   POST   { ... }                    store a holding (calculators.edit)      → 201 row
 *   DELETE ?id=<uuid>                 remove a holding (calculators.edit)     → { ok, id }
 *
 * Financed-emission columns arrive pre-computed (POST /api/pcaf/calculate)
 * so the user can preview and tweak before committing.
 */
export default route({ auth: 'session' })
  .get({
    permission: 'data.view',
    query: query({ year: q.int(1990, 2100).optional(), asset_class: q.enum(PCAF_ASSET_CLASSES).optional() }),
    handler: (ctx) =>
      listAssets(ctx.sql, ctx.orgId, ctx.query.year ?? new Date().getFullYear(), ctx.query.asset_class ?? null),
  })
  .post({
    permission: 'calculators.edit',
    body: pcafAssetSchema,
    handler: async (ctx) => created(await createAsset(ctx.sql, ctx.orgId, ctx.userId, ctx.body)),
  })
  .delete({
    permission: 'calculators.edit',
    query: query({ id: q.uuid() }),
    handler: async (ctx) => ({ ok: true, id: await deleteAsset(ctx.sql, ctx.orgId, ctx.query.id) }),
  })
