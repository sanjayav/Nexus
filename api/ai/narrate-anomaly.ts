import { z } from 'zod'
import { route } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { log, describeError } from '../../server/http/log.js'
import { uuid } from '../../server/http/validate.js'
import { narrateAnomaly, type AnomalyNarrationContext } from '../../server/ai/claude.js'
import { aiGate, aiLabel, aiResultError } from '../../server/ai/llm.js'
import { withAi } from '../../server/ai/session.js'
import {
  anomalyFacility,
  findAnomaly,
  listAnomalies,
  quarterlyActivity,
  saveAnomalyNarrative,
  type AnomalyFacility,
  type AnomalyNarrative,
  type QuarterActivity,
} from '../../server/ai/repo.js'

/**
 * POST /api/ai/narrate-anomaly
 *
 * Returns a plain-English explanation of a flagged anomaly, grounded in the
 * underlying activity_data for the affected facility & scope. Narrative is
 * cached on the `anomalies` row together with its locale
 * (`ai_narrative_locale`, NULL = 'en'); a call in the same locale returns the
 * stored text unless `regenerate: true` is passed, a call in another locale
 * regenerates. Cache hit costs zero model tokens.
 *
 * GET /api/ai/narrate-anomaly — the organisation's stored anomalies with
 * facility name and cached narrative metadata (no model call).
 *
 * Both gated `analytics.view`. Gate, limits, budget and audit for the
 * narration: server/ai/session.ts (a stored narrative calls no model).
 */

const narrateBody = z.object({
  anomalyId: uuid,
  regenerate: z.boolean().optional(),
})

function toNum(v: string | number | null | undefined, fallback = 0): number {
  if (v == null) return fallback
  const n = typeof v === 'number' ? v : Number(v)
  return isFinite(n) ? n : fallback
}

/** Postgres NUMERIC arrives as a string; the client calls toFixed() on these. */
function numOrNull(v: unknown): number | null {
  if (v == null) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export default route({ auth: 'session', permission: 'analytics.view' })
  .get({
    handler: async (ctx) => {
      const rows = await listAnomalies(ctx.sql, ctx.orgId)
      return {
        anomalies: rows.map((r) => ({
          ...r,
          expected_value: numOrNull(r.expected_value),
          actual_value: numOrNull(r.actual_value),
          deviation_pct: numOrNull(r.deviation_pct),
        })),
      }
    },
  })
  .post({
    body: narrateBody,
    handler: async (ctx) => {
      // The gate applies to stored narratives too: AI off means no AI content.
      const gate = await aiGate(ctx)
      const { anomalyId, regenerate } = ctx.body
      const sql = ctx.sql
      const orgId = ctx.orgId

      // 1. The anomaly, scoped to the caller's org.
      const anomaly = await findAnomaly(sql, orgId, anomalyId)
      if (!anomaly) throw httpError.notFound('anomaly_not_found')

      // 2. Cache hit: stored narrative in the caller's locale, unless the
      //    caller asked to regenerate. Locale is part of the cache key.
      const cachedLocale = anomaly.ai_narrative_locale ?? 'en'
      if (anomaly.ai_narrative && !regenerate && cachedLocale === gate.locale) {
        return {
          narrative: anomaly.ai_narrative,
          generatedAt: anomaly.ai_narrative_generated_at,
          cached: true,
          usage: {
            tokensIn: anomaly.ai_narrative_tokens_in ?? 0,
            tokensOut: anomaly.ai_narrative_tokens_out ?? 0,
            cached: 0,
          },
          ...aiLabel(gate.locale, { model: anomaly.ai_narrative_model ?? undefined }),
        }
      }

      // 3. Context: facility + period-over-period activity data.
      let facility: AnomalyFacility | null = null
      if (anomaly.facility_id) {
        facility = (await anomalyFacility(sql, orgId, anomaly.facility_id)) ?? null
      }

      // activity_data by (year, quarter) for the same facility + scope, most
      // recent 8 quarters: enough to compare like quarters, bounded prompt.
      let history: QuarterActivity[] = []
      if (anomaly.facility_id && anomaly.scope != null) {
        history = await quarterlyActivity(sql, orgId, anomaly.facility_id, anomaly.scope)
      }

      const cleanHistory = history.map((h) => ({
        period_year: h.period_year,
        period_quarter: h.period_quarter,
        co2e_tonnes: toNum(h.co2e_tonnes),
        activity_value: toNum(h.activity_value),
        activity_unit: h.activity_unit,
        emission_factor: h.emission_factor == null ? null : toNum(h.emission_factor, 0),
        ef_source: h.ef_source,
      }))

      // Has the EF source string varied across periods?
      const efSources = new Set(cleanHistory.map((h) => h.ef_source).filter((s): s is string => !!s))

      const narration: AnomalyNarrationContext = {
        anomaly: {
          severity: anomaly.severity,
          title: anomaly.title,
          description: anomaly.description,
          metric: anomaly.metric,
          scope: anomaly.scope,
          expected_value: anomaly.expected_value == null ? null : toNum(anomaly.expected_value),
          actual_value: anomaly.actual_value == null ? null : toNum(anomaly.actual_value),
          deviation_pct: anomaly.deviation_pct == null ? null : toNum(anomaly.deviation_pct),
        },
        facility,
        history: cleanHistory,
        ef_source_changed: efSources.size > 1,
        limited_context: cleanHistory.length < 2,
      }

      // 4. The org's model, in the caller's language.
      return withAi(ctx, { feature: 'anomaly_narrative' }, async (ai) => {
        ai.about('anomaly', anomalyId)
        const result = await narrateAnomaly(narration, { provider: ai.provider, locale: ai.locale })
        if (!result.ok || !result.text) throw aiResultError(result)

        // 5. Persist so later reads are cache hits.
        const generatedAt = new Date().toISOString()
        const model = result.model ?? ai.provider.model
        const narrative: AnomalyNarrative = {
          text: result.text,
          generatedAt,
          model,
          tokensIn: result.tokensIn ?? 0,
          tokensOut: result.tokensOut ?? 0,
          locale: gate.locale,
        }
        try {
          await saveAnomalyNarrative(sql, orgId, anomalyId, narrative)
        } catch (err) {
          // ai_narrative_locale not migrated on this database — store without it.
          log.warn('anomaly_narrative_locale_column_missing', { requestId: ctx.requestId, ...describeError(err) })
          await saveAnomalyNarrative(sql, orgId, anomalyId, narrative, { legacyColumns: true })
        }

        return {
          narrative: result.text,
          generatedAt,
          cached: false,
          usage: {
            tokensIn: result.tokensIn ?? 0,
            tokensOut: result.tokensOut ?? 0,
            cached: result.cached ?? 0,
          },
          ...ai.label(result),
        }
      })
    },
  })
