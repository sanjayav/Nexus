/** Material topics (double materiality): view `material-topics`, actions upsert / remove. */
import { created } from '../../http/route.js'
import { removeMaterialTopicBody, upsertMaterialTopicBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

/** impact_score / financial_score are INTEGER columns; the matrix scale allows decimals (4.7 → 5). */
const toScore = (v: number | null | undefined): number | null => (v == null ? null : Math.round(v))

export const views = {
  'material-topics': orgAction({
    permission: VIEW,
    schema: viewQuery('material-topics', {}),
    run: async (ctx) => ctx.sql`
      SELECT id, framework_id, topic_name, topic_category, linked_gri_codes,
             impact_score, financial_score, dma_status, rationale, owner_email,
             assessed_at, created_at
      FROM material_topics WHERE org_id = ${ctx.orgId}
      ORDER BY (COALESCE(impact_score,0) + COALESCE(financial_score,0)) DESC, topic_name ASC
    `,
  }),
}

export const actions = {
  'upsert-material-topic': orgAction({
    permission: 'admin.org',
    schema: upsertMaterialTopicBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      const impact = toScore(b.impact_score)
      const financial = toScore(b.financial_score)
      const status = b.dma_status || 'identified'
      const assessedAt = b.dma_status && b.dma_status !== 'identified' ? new Date().toISOString() : null
      const codes = JSON.stringify(b.linked_gri_codes ?? [])
      if (b.id) {
        await sql`
          UPDATE material_topics SET
            topic_name = ${b.topic_name}, topic_category = ${b.topic_category || null},
            linked_gri_codes = ${codes}::jsonb,
            impact_score = ${impact}, financial_score = ${financial},
            dma_status = ${status},
            rationale = ${b.rationale || null}, owner_email = ${b.owner_email || null},
            assessed_at = ${assessedAt}
          WHERE id = ${b.id} AND org_id = ${orgId}
        `
        return { ok: true, id: b.id }
      }
      const rows = (await sql`
        INSERT INTO material_topics (org_id, framework_id, topic_name, topic_category, linked_gri_codes, impact_score,
                                     financial_score, dma_status, rationale, owner_email, assessed_at)
        VALUES (${orgId}, ${b.framework_id || 'gri'}, ${b.topic_name}, ${b.topic_category || null}, ${codes}::jsonb,
                ${impact}, ${financial}, ${status}, ${b.rationale || null}, ${b.owner_email || null}, ${assessedAt})
        ON CONFLICT (org_id, framework_id, topic_name) DO UPDATE SET
          impact_score = EXCLUDED.impact_score, financial_score = EXCLUDED.financial_score,
          dma_status = EXCLUDED.dma_status, rationale = EXCLUDED.rationale
        RETURNING id
      `) as Array<{ id: string }>
      return created({ ok: true, id: rows[0]?.id })
    },
  }),

  'remove-material-topic': orgAction({
    permission: 'admin.org',
    schema: removeMaterialTopicBody,
    run: async (ctx, b) => {
      await ctx.sql`DELETE FROM material_topics WHERE id = ${b.id} AND org_id = ${ctx.orgId}`
      return { ok: true }
    },
  }),
}
