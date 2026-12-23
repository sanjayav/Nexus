import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { describeError, log } from '../../server/http/log.js'
import { aiResultError } from '../../server/ai/llm.js'
import { withAi } from '../../server/ai/session.js'
import { draftLocale, loadDraftGrounding, runDraft } from '../../server/ai/draft.js'
import { insertDraft, orgGrounding } from '../../server/ai/repo.js'
import { aiDraftRequestSchema, type AiDraftResponse } from '../../shared/contracts/ai.js'

/**
 * POST /api/ai/draft — AI disclosure text with citations
 * (shared/contracts/ai.ts aiDraftRequestSchema → aiDraftResponseSchema).
 *
 * `action` drafts a section from scratch or reworks the user's `selection`
 * (rewrite / shorten / expand / formal / translate). Grounding is the
 * organisation's approved values of the reporting year for the disclosure
 * (`questionnaireItemId`) or the named `section`, optionally one unit
 * (server/ai/draft.ts). `outputLanguage` sets the language of the text (the
 * report's language); without it the caller's language is used. Every figure in the answer is a cited stored value;
 * numerals the model wrote itself are reported in `numerals.unverified`.
 * The draft is stored and can be placed into a report section with
 * POST /api/ai/insert-draft.
 *
 * For people who write reports: `reports.view` (the grounding is the
 * organisation's approved values, which that permission guards everywhere
 * else) plus `reports.create` or `reports.author`; API keys with the same
 * permissions included. Gate, limits, budget and audit: server/ai/session.ts.
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  // Required of everyone; the handler then asks for one of the two writing permissions.
  permission: 'reports.view',
  apiKeys: true,
  body: aiDraftRequestSchema,
  handler: async (ctx) => {
    if (!ctx.can('reports.create') && !ctx.can('reports.author')) {
      throw httpError.forbidden('forbidden', { details: { required: ['reports.create', 'reports.author'] } })
    }
    return withAi(ctx, { feature: 'draft' }, async (ai): Promise<AiDraftResponse> => {
      const request = ctx.body
      const action = request.action ?? 'draft'
      // The text is written in the language of the report it goes into, not necessarily the caller's.
      const locale = draftLocale(request, ai.locale)
      // Organisation context comes from the control plane; values from the region database.
      const [org, grounding] = await Promise.all([
        orgGrounding(ctx.db, ctx.orgId),
        loadDraftGrounding(ctx.sql, ctx.orgId, request, locale),
      ])
      const { result, resolved } = await runDraft(ai.provider, { request, action, grounding, org, locale })
      if (!result.ok || !resolved) throw aiResultError(result)

      let draftId: string | null = null
      try {
        draftId = await insertDraft(ctx.sql, {
          orgId: ctx.orgId,
          userId: ctx.userId,
          action,
          frameworkId: request.framework ?? grounding.item?.framework_id ?? null,
          section: request.section ?? null,
          questionnaireItemId: request.questionnaireItemId ?? null,
          reportingYear: grounding.reportingYear,
          entityId: request.entityId ?? null,
          text: resolved.text,
          segments: resolved.segments,
          citations: resolved.citations,
          unverified: resolved.numerals.unverified,
          model: result.model,
          provider: result.provider,
          locale,
          tokensIn: result.usage.tokensIn,
          tokensOut: result.usage.tokensOut,
        })
      } catch (err) {
        // The text is still returned; without an id it cannot be inserted, only copied.
        log.error('ai_draft_persist_failed', { requestId: ctx.requestId, ...describeError(err) })
      }
      ai.about('ai_draft', draftId, {
        action,
        sources: grounding.sources.length,
        citations: resolved.citations.length,
        unverified_numerals: resolved.numerals.unverified.length,
      })
      return {
        draftId,
        action,
        text: resolved.text,
        segments: resolved.segments,
        citations: resolved.citations,
        numerals: resolved.numerals,
        grounding: { reportingYear: grounding.reportingYear, sources: grounding.sources.length },
        usage: ai.usage(),
        ...ai.label(result),
      }
    })
  },
})
