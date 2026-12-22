/**
 * Double materiality assessment (DMA): topics, impacts / risks /
 * opportunities (IROs), stakeholder concern ratings and the finalize step
 * that turns scores into a material / not-material verdict per topic.
 *
 * Schema: db/migrations (0000_baseline + 0001_handler_ddl). Every write is
 * scoped to the caller's org; IRO and stakeholder rows hang off a topic that
 * must belong to that org.
 */
import { z } from 'zod'
import type { Sql } from '../platform/db.js'
import { httpError } from '../http/errors.js'
import { created, reply, type Reply } from '../http/route.js'
import { uuid } from '../http/validate.js'

const horizon = z.enum(['short', 'medium', 'long'])
const rating = z.number().int().min(1).max(5)

export const upsertTopicSchema = z.object({
  id: uuid.optional(),
  framework_id: z.string().min(1).max(64).optional(),
  topic_name: z.string().min(1).max(300),
  topic_category: z.string().max(200).nullable().optional(),
  impact_score: z.number().nullable().optional(),
  financial_score: z.number().nullable().optional(),
  likelihood: rating.nullable().optional(),
  severity: rating.nullable().optional(),
  time_horizon: horizon.nullable().optional(),
  threshold: z.number().nullable().optional(),
  rationale: z.string().max(10_000).nullable().optional(),
  linked_gri_codes: z.array(z.string().max(64)).max(200).optional(),
  dma_status: z.enum(['identified', 'assessed', 'material', 'not_material', 'pending_review']).optional(),
})

export const iroSchema = z.object({
  topic_id: uuid,
  type: z.enum(['impact', 'risk', 'opportunity']),
  description: z.string().min(1).max(10_000),
  severity: rating.optional(),
  likelihood: rating.optional(),
  time_horizon: horizon.optional(),
  scope: z.string().max(500).optional(),
})

export const stakeholderSchema = z.object({
  topic_id: uuid,
  stakeholder_group: z.enum([
    'investors',
    'employees',
    'customers',
    'suppliers',
    'regulators',
    'civil_society',
    'other',
  ]),
  concern_rating: rating,
  notes: z.string().max(10_000).optional(),
})

export type UpsertTopicInput = z.infer<typeof upsertTopicSchema>
export type IroInput = z.infer<typeof iroSchema>
export type StakeholderInput = z.infer<typeof stakeholderSchema>

export interface MaterialityOverview {
  topics: unknown[]
  iros: unknown[]
  stakeholders: unknown[]
}

export async function loadMateriality(sql: Sql, orgId: string): Promise<MaterialityOverview> {
  const topics = await sql`
    SELECT id, framework_id, topic_name, topic_category, linked_gri_codes,
           impact_score, financial_score, likelihood, severity, time_horizon,
           is_material, threshold, dma_status, rationale, owner_email,
           assessed_at, created_at
    FROM material_topics WHERE org_id = ${orgId}
    ORDER BY topic_name ASC
  `
  const iros = await sql`
    SELECT iro.id, iro.topic_id, iro.type, iro.description, iro.severity,
           iro.likelihood, iro.time_horizon, iro.scope, iro.created_at
    FROM material_topic_iro iro
    JOIN material_topics t ON t.id = iro.topic_id
    WHERE t.org_id = ${orgId}
    ORDER BY iro.created_at DESC
  `
  const stakeholders = await sql`
    SELECT s.id, s.topic_id, s.stakeholder_group, s.concern_rating, s.notes, s.created_at
    FROM material_topic_stakeholder s
    JOIN material_topics t ON t.id = s.topic_id
    WHERE t.org_id = ${orgId}
    ORDER BY s.created_at DESC
  `
  return { topics, iros, stakeholders }
}

/** Update by id (200) or insert / merge on (org, framework, name) (201). */
export async function upsertTopic(sql: Sql, orgId: string, b: UpsertTopicInput): Promise<Reply> {
  const impactInt = b.impact_score == null ? null : Math.round(b.impact_score)
  const finInt = b.financial_score == null ? null : Math.round(b.financial_score)
  const linkedJson = JSON.stringify(b.linked_gri_codes ?? [])
  const assessedAt = b.dma_status && b.dma_status !== 'identified' ? new Date().toISOString() : null

  if (b.id) {
    await sql`
      UPDATE material_topics SET
        topic_name = ${b.topic_name},
        topic_category = ${b.topic_category ?? null},
        linked_gri_codes = ${linkedJson}::jsonb,
        impact_score = ${impactInt},
        financial_score = ${finInt},
        likelihood = ${b.likelihood ?? null},
        severity = ${b.severity ?? null},
        time_horizon = ${b.time_horizon ?? null},
        threshold = ${b.threshold ?? null},
        dma_status = ${b.dma_status ?? 'identified'},
        rationale = ${b.rationale ?? null},
        assessed_at = ${assessedAt}
      WHERE id = ${b.id} AND org_id = ${orgId}
    `
    return reply(200, { ok: true, id: b.id })
  }
  const rows = (await sql`
    INSERT INTO material_topics
      (org_id, framework_id, topic_name, topic_category, linked_gri_codes,
       impact_score, financial_score, likelihood, severity, time_horizon,
       threshold, dma_status, rationale, assessed_at)
    VALUES
      (${orgId}, ${b.framework_id ?? 'gri'}, ${b.topic_name}, ${b.topic_category ?? null},
       ${linkedJson}::jsonb, ${impactInt}, ${finInt}, ${b.likelihood ?? null},
       ${b.severity ?? null}, ${b.time_horizon ?? null}, ${b.threshold ?? null},
       ${b.dma_status ?? 'identified'}, ${b.rationale ?? null}, ${assessedAt})
    ON CONFLICT (org_id, framework_id, topic_name) DO UPDATE SET
      impact_score = EXCLUDED.impact_score,
      financial_score = EXCLUDED.financial_score,
      dma_status = EXCLUDED.dma_status
    RETURNING id
  `) as Array<{ id: string }>
  return created({ ok: true, id: rows[0]?.id })
}

async function assertTopicOwned(sql: Sql, orgId: string, topicId: string): Promise<void> {
  const own = (await sql`SELECT 1 FROM material_topics WHERE id = ${topicId} AND org_id = ${orgId}`) as unknown[]
  if (own.length === 0) throw httpError.notFound('topic_not_found')
}

export async function addIro(sql: Sql, orgId: string, b: IroInput): Promise<Reply> {
  await assertTopicOwned(sql, orgId, b.topic_id)
  const rows = (await sql`
    INSERT INTO material_topic_iro (topic_id, type, description, severity, likelihood, time_horizon, scope)
    VALUES (${b.topic_id}, ${b.type}, ${b.description}, ${b.severity ?? null}, ${b.likelihood ?? null}, ${b.time_horizon ?? null}, ${b.scope ?? null})
    RETURNING id
  `) as Array<{ id: string }>
  return created({ ok: true, id: rows[0]?.id })
}

export async function addStakeholder(sql: Sql, orgId: string, b: StakeholderInput): Promise<Reply> {
  await assertTopicOwned(sql, orgId, b.topic_id)
  const rows = (await sql`
    INSERT INTO material_topic_stakeholder (topic_id, stakeholder_group, concern_rating, notes)
    VALUES (${b.topic_id}, ${b.stakeholder_group}, ${b.concern_rating}, ${b.notes ?? null})
    RETURNING id
  `) as Array<{ id: string }>
  return created({ ok: true, id: rows[0]?.id })
}

/**
 * Per-topic verdict. Topics without an impact score take the average
 * stakeholder concern rating; topics without a financial score take
 * likelihood × severity rescaled to 1–5. A topic is material when either
 * axis reaches its threshold (default 3.0).
 */
export async function finalizeMateriality(
  sql: Sql,
  orgId: string,
): Promise<{ ok: true; count: number; topics: unknown[] }> {
  await sql`
    UPDATE material_topics t SET impact_score = sub.avg_score
    FROM (
      SELECT topic_id, ROUND(AVG(concern_rating)::numeric, 2) AS avg_score
      FROM material_topic_stakeholder
      GROUP BY topic_id
    ) sub
    WHERE t.id = sub.topic_id
      AND t.org_id = ${orgId}
      AND (t.impact_score IS NULL)
  `
  await sql`
    UPDATE material_topics t SET financial_score = LEAST(5, GREATEST(1, ROUND((COALESCE(likelihood,0) * COALESCE(severity,0))::numeric / 5)))
    WHERE org_id = ${orgId}
      AND financial_score IS NULL
      AND likelihood IS NOT NULL AND severity IS NOT NULL
  `
  const topics = (await sql`
    UPDATE material_topics SET
      is_material = (COALESCE(impact_score,0) >= COALESCE(threshold, 3.0))
                    OR (COALESCE(financial_score,0) >= COALESCE(threshold, 3.0)),
      dma_status = CASE
        WHEN (COALESCE(impact_score,0) >= COALESCE(threshold,3.0))
          OR (COALESCE(financial_score,0) >= COALESCE(threshold,3.0))
        THEN 'material'
        ELSE 'not_material'
      END,
      assessed_at = now()
    WHERE org_id = ${orgId}
    RETURNING id, topic_name, is_material, impact_score, financial_score, threshold
  `) as unknown[]
  return { ok: true, count: topics.length, topics }
}
