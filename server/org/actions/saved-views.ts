/** Saved filter views per page: private to their owner, or shared with the organisation. */
import { httpError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { q } from '../../http/validate.js'
import { deleteSavedViewBody, saveViewBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

interface SavedViewRow {
  id: string
  page: string
  name: string
  filters: unknown
  is_default: boolean
  is_shared: boolean
  user_id: string
  created_at: string
  updated_at: string
}

export const views = {
  'saved-views': orgAction({
    permission: VIEW,
    schema: viewQuery('saved-views', { page: q.string(100) }),
    run: async (ctx, input) => {
      const me = ctx.principal.sub
      const rows = (await ctx.sql`
        SELECT id, page, name, filters, is_default, is_shared, user_id, created_at, updated_at
        FROM saved_views
        WHERE org_id = ${ctx.orgId} AND page = ${input.page} AND (user_id = ${me} OR is_shared = true)
        ORDER BY is_default DESC, name ASC
      `) as SavedViewRow[]
      return rows.map((r) => ({ ...r, owned_by_me: r.user_id === me }))
    },
  }),
}

export const actions = {
  'save-view': orgAction({
    permission: 'member',
    schema: saveViewBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      const me = ctx.principal.sub
      const isDefault = b.is_default === true
      // A new default replaces the caller's previous default for the page.
      if (isDefault)
        await sql`UPDATE saved_views SET is_default = false WHERE user_id = ${me} AND org_id = ${orgId} AND page = ${b.page}`
      const rows = (await sql`
        INSERT INTO saved_views (org_id, user_id, page, name, filters, is_shared, is_default)
        VALUES (${orgId}, ${me}, ${b.page}, ${b.name}, ${JSON.stringify(b.filters)}::jsonb, ${b.is_shared === true}, ${isDefault})
        RETURNING id, page, name, filters, is_default, is_shared, user_id, created_at, updated_at
      `) as SavedViewRow[]
      return created({ ...rows[0], owned_by_me: true })
    },
  }),

  'delete-saved-view': orgAction({
    permission: 'member',
    schema: deleteSavedViewBody,
    run: async (ctx, b) => {
      // Only the owner deletes; a shared view stays visible to others until then.
      const del = (await ctx.sql`
        DELETE FROM saved_views WHERE id = ${b.id} AND user_id = ${ctx.principal.sub} AND org_id = ${ctx.orgId}
        RETURNING id
      `) as Array<{ id: string }>
      if (del.length === 0) throw httpError.notFound()
      return { ok: true }
    },
  }),
}
