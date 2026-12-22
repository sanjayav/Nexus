/**
 * XBRL footnotes — per data_value annotations surfaced in the Fact Details panel.
 *
 *   GET    /api/footnotes?data_value_id=…   → { footnotes }                  (data.view)
 *   POST   /api/footnotes                   → 201 { footnote }  { data_value_id, footnote_text } (data.upload)
 *   DELETE /api/footnotes?id=…              → { ok, id } — author only        (data.upload)
 *
 * Every path is scoped by the shared data_value ownership predicate
 * (server/tenancy/tenancy.ts), so a caller cannot touch another tenant's footnotes. The
 * reporting year alone is not a tenant key — legacy values of several orgs
 * share one year.
 */
import { z } from 'zod'
import { route, created } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { q, uuid } from '../server/http/validate.js'
import { loadOwnedDataValue } from '../server/tenancy/tenancy.js'
import { deleteOwnFootnote, insertFootnote, listFootnotes } from '../server/data/repo.js'

export default route({ auth: 'session' })
  .get({
    permission: 'data.view',
    query: z.object({ data_value_id: q.uuid() }),
    handler: async (ctx) => {
      const id = ctx.query.data_value_id
      if (!(await loadOwnedDataValue(ctx.sql, ctx.orgId, id))) throw httpError.notFound('data_value_not_found')
      const footnotes = await listFootnotes(ctx.sql, id)
      return { footnotes }
    },
  })
  .post({
    permission: 'data.upload',
    body: z.object({ data_value_id: uuid, footnote_text: z.string().min(1).max(2000) }),
    handler: async (ctx) => {
      const b = ctx.body
      if (!(await loadOwnedDataValue(ctx.sql, ctx.orgId, b.data_value_id)))
        throw httpError.notFound('data_value_not_found')
      const footnote = await insertFootnote(ctx.sql, {
        dataValueId: b.data_value_id,
        text: b.footnote_text,
        createdBy: ctx.principal.sub,
      })
      return created({ footnote })
    },
  })
  .delete({
    permission: 'data.upload',
    query: z.object({ id: q.uuid() }),
    handler: async (ctx) => {
      // Author-only delete — creator and organisation scope checked in one statement.
      const deleted = await deleteOwnFootnote(ctx.sql, ctx.orgId, ctx.query.id, ctx.principal.sub)
      if (!deleted) throw httpError.notFound('footnote_not_found')
      return { ok: true, id: deleted }
    },
  })
