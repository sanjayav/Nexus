import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { aiResultError } from '../../server/ai/llm.js'
import { withAi } from '../../server/ai/session.js'
import { explainValue, loadAssignmentFacts } from '../../server/ai/assignmentInsight.js'
import { aiExplainValueRequestSchema, type AiExplainValueResponse } from '../../shared/contracts/ai.js'

/**
 * POST /api/ai/explain-value — a short explanation of one reported value
 * (shared/contracts/ai.ts aiExplainValueRequestSchema → aiExplainValueResponseSchema):
 * what it measures, how it compares with the prior year, what the data checks
 * found and whether evidence supports it. Built from stored facts only
 * (server/ai/assignmentInsight.ts); each statement cites its fact.
 *
 * Any signed-in person, for an assignment they may see (the visibility rule
 * of /api/workflow: their units, or their own / reviewed / approved items);
 * anything else is 404. People only. Gate, limits, budget and audit:
 * server/ai/session.ts.
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  apiKeys: false,
  body: aiExplainValueRequestSchema,
  handler: (ctx) =>
    withAi(ctx, { feature: 'explain_value' }, async (ai): Promise<AiExplainValueResponse> => {
      const facts = await loadAssignmentFacts(ctx, ctx.body.assignmentId, ai.locale)
      if (!facts) throw httpError.notFound()
      ai.about('assignment', facts.assignmentId)
      const out = await explainValue(ai.provider, facts, ai.locale)
      if (!out.result.ok) throw aiResultError(out.result)
      return {
        assignmentId: facts.assignmentId,
        text: out.text,
        citations: out.citations,
        numerals: out.numerals,
        usage: ai.usage(),
        ...ai.label(out.result),
      }
    }),
})
