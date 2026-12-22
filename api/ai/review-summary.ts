import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { describeError, log } from '../../server/http/log.js'
import { aiGate, aiLabel, aiResultError } from '../../server/ai/llm.js'
import { withAi } from '../../server/ai/session.js'
import { loadAssignmentFacts, summariseForReview } from '../../server/ai/assignmentInsight.js'
import { findReviewSummary, saveReviewSummary } from '../../server/ai/repo.js'
import {
  aiCitationSchema,
  aiNumeralCheckSchema,
  aiReviewPointSchema,
  aiReviewSummaryRequestSchema,
  type AiReviewSummaryResponse,
} from '../../shared/contracts/ai.js'

/**
 * POST /api/ai/review-summary — the briefing shown at the top of a submission
 * for its reviewer (shared/contracts/ai.ts aiReviewSummaryRequestSchema →
 * aiReviewSummaryResponseSchema): what was submitted, what changed, which
 * data checks fired, the state of the evidence. `facts` are computed by the
 * server; `summary` and `points` are the model's wording of them.
 *
 * Stored per assignment version and language (ai_review_summaries): the same
 * version answers from the store (`cached: true`, no model call, no budget);
 * an edited or resubmitted assignment has a new version and gets a new
 * summary. `regenerate: true` asks the model again.
 *
 * Any signed-in person, for an assignment they may see (404 otherwise).
 * People only. Gate, limits, budget and audit: server/ai/session.ts.
 */
const storedSummary = z.object({
  summary: z.string(),
  points: z.array(aiReviewPointSchema),
  citations: z.array(aiCitationSchema),
  numerals: aiNumeralCheckSchema,
})

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  apiKeys: false,
  body: aiReviewSummaryRequestSchema,
  handler: async (ctx): Promise<AiReviewSummaryResponse> => {
    const { assignmentId, regenerate } = ctx.body
    // The gate applies to stored summaries too: AI off means no AI content.
    const gate = await aiGate(ctx)
    const facts = await loadAssignmentFacts(ctx, assignmentId, gate.locale)
    if (!facts) throw httpError.notFound()
    const key = {
      orgId: ctx.orgId,
      assignmentId: facts.assignmentId,
      rowVersion: facts.rowVersion,
      locale: gate.locale,
    }

    if (!regenerate) {
      const hit = await findReviewSummary(ctx.sql, key)
      const stored = hit ? storedSummary.safeParse(hit.summary) : null
      if (hit && stored?.success) {
        const provider = hit.provider === 'anthropic' || hit.provider === 'openai_compatible' ? hit.provider : undefined
        return {
          assignmentId: facts.assignmentId,
          rowVersion: facts.rowVersion,
          cached: true,
          generatedAt: hit.created_at instanceof Date ? hit.created_at.toISOString() : hit.created_at,
          ...stored.data,
          facts: facts.computed,
          usage: { tokensIn: hit.tokens_in ?? 0, tokensOut: hit.tokens_out ?? 0, cached: 0 },
          ...aiLabel(gate.locale, { provider, model: hit.model ?? undefined }),
        }
      }
    }

    return withAi(ctx, { feature: 'review_summary' }, async (ai) => {
      ai.about('assignment', facts.assignmentId, { row_version: facts.rowVersion })
      const { result, body } = await summariseForReview(ai.provider, facts, ai.locale)
      if (!result.ok || !body) throw aiResultError(result)
      try {
        await saveReviewSummary(ctx.sql, {
          ...key,
          summary: body,
          model: result.model,
          provider: result.provider,
          tokensIn: result.usage.tokensIn,
          tokensOut: result.usage.tokensOut,
          userId: ctx.userId,
        })
      } catch (err) {
        log.error('ai_review_summary_persist_failed', { requestId: ctx.requestId, ...describeError(err) })
      }
      return {
        assignmentId: facts.assignmentId,
        rowVersion: facts.rowVersion,
        cached: false,
        generatedAt: new Date().toISOString(),
        ...body,
        facts: facts.computed,
        usage: ai.usage(),
        ...ai.label(result),
      }
    })
  },
})
