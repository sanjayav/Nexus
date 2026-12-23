import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { log, describeError } from '../../server/http/log.js'
import { matchEmissionFactor } from '../../server/ai/claude.js'
import { aiResultError } from '../../server/ai/llm.js'
import { withAi } from '../../server/ai/session.js'
import { efMatchCandidates, insertEfMatch } from '../../server/ai/repo.js'

/**
 * POST /api/ai/match-ef — the org's model picks the best emission factor for
 * a supplier / spend line from up to 50 candidates in the factor library.
 * Gated `calculators.edit`. Gate, limits, budget and audit: server/ai/session.ts.
 */
const body = z.object({
  vendorName: z.string().min(1).max(200),
  spendCategory: z.string().optional(),
  region: z.enum(['UK', 'US', 'EU', 'GLOBAL', 'IN', 'CN', 'JP', 'AU', 'CA', 'DE', 'FR']).optional(),
  spendAmount: z.number().optional(),
  spendCurrency: z.string().length(3).optional(),
  scope: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  category: z.string().optional(),
})

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'calculators.edit',
  body,
  handler: (ctx) =>
    withAi(ctx, { feature: 'ef_match' }, async (ai) => {
      const input = ctx.body
      const scope = input.scope ?? 3
      const region = input.region ?? null
      const category = input.category ?? null

      // Candidate EFs: scope (3 by default for spend-based matching), category
      // hint when given, region IN (region, 'GLOBAL') so the model can fall back
      // to GLOBAL. Capped at 50 — real choice, bounded cost and latency.
      // Each candidate is the full EF row (server/ai/repo.ts EfMatchCandidate), mirrored in the
      // frontend AiEfMatchResponse type in src/lib/api.ts.
      const candidates = await efMatchCandidates(ctx.sql, ctx.orgId, { scope, category, region })
      if (candidates.length === 0) throw httpError.notFound('ef_candidates_not_found')

      const match = await matchEmissionFactor(
        {
          vendorName: input.vendorName,
          spendCategory: input.spendCategory,
          region: input.region,
          spendAmount: input.spendAmount,
          spendCurrency: input.spendCurrency,
          category: input.category,
          candidates,
        },
        { provider: ai.provider, locale: ai.locale },
      )
      if (!match.ok || !match.result) throw aiResultError(match)
      const result = match.result

      // The model may only pick ef_ids from the candidate set — guards against
      // hallucinated ids that would 404 downstream.
      const byId = new Map(candidates.map((c) => [c.id, c]))
      const topId = result.top_match.ef_id
      const topEf = byId.get(topId)
      if (!topEf) {
        throw httpError.unprocessable('ai_match_invalid', {
          details: { ef_id: topId },
          log: `model returned ef_id ${topId} outside the candidate set`,
        })
      }
      const validAlternates = (result.alternates ?? []).filter((a) => byId.has(a.ef_id))
      const altEfs = validAlternates.map((a) => ({
        ef: byId.get(a.ef_id),
        confidence: a.confidence,
        reasoning: a.reasoning,
      }))

      // Persist the suggestion for audit and quality analysis. A failure is
      // logged, not fatal: the answer is still returned.
      let matchId: string | null = null
      ai.about('emission_factor', topId, { candidates: candidates.length })
      try {
        matchId = await insertEfMatch(ctx.sql, {
          orgId: ctx.orgId,
          vendorName: input.vendorName,
          spendCategory: input.spendCategory ?? null,
          region: input.region ?? null,
          spendAmount: input.spendAmount ?? null,
          spendCurrency: input.spendCurrency ?? null,
          recommendedEfId: topId,
          confidence: result.top_match.confidence,
          alternates: validAlternates,
          reasoning: result.top_match.reasoning,
          model: match.model ?? ai.provider.model,
          tokensIn: match.tokensIn ?? null,
          tokensOut: match.tokensOut ?? null,
          cachedTokens: match.cached ?? null,
        })
      } catch (err) {
        log.warn('ai_ef_match_persist_failed', { requestId: ctx.requestId, ...describeError(err) })
      }

      return {
        match: {
          id: matchId,
          ef: topEf,
          confidence: result.top_match.confidence,
          reasoning: result.top_match.reasoning,
          alternates: altEfs,
          overallNotes: result.overall_notes ?? null,
        },
        usage: {
          tokensIn: match.tokensIn,
          tokensOut: match.tokensOut,
          cached: match.cached,
        },
        ...ai.label(match),
      }
    }),
})
