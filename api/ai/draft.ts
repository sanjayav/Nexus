import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { draftNarrative, DRAFT_FRAMEWORKS } from '../../server/ai/claude.js'
import { aiGate, aiLabel, aiProviderFailed } from '../../server/ai/llm.js'
import { approvedSectionValues, orgGrounding } from '../../server/ai/repo.js'

/**
 * POST /api/ai/draft — AI-drafted disclosure narrative for one report section,
 * grounded in the organisation's approved values. Gated `reports.create`;
 * 403 `ai_disabled` / 503 `ai_not_configured` from the org's AI settings;
 * 20 drafts per minute per organisation.
 *
 * Framework ids: legacy short ids plus the China pack ('cn-sse', 'cn-csds',
 * 'hkex-esg', 'cass-esg').
 */
const body = z.object({
  framework: z.enum(DRAFT_FRAMEWORKS),
  section: z.string().min(1).max(200),
  tone: z.enum(['formal', 'narrative', 'concise']).optional(),
})

interface OrgContext {
  name: string
  industry?: string
  country?: string
}

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'reports.create',
  body,
  handler: async (ctx) => {
    const gate = await aiGate(ctx)
    await ctx.rateLimit({ key: `ai:${ctx.orgId}`, windowSeconds: 60, max: 20 })
    const { framework, section, tone } = ctx.body

    // Organisation context for grounding (control plane).
    const orgContext: OrgContext = ((await orgGrounding(ctx.db, ctx.orgId)) as OrgContext | undefined) ?? {
      name: 'Unknown',
    }

    // Approved values whose questionnaire section matches the requested one.
    // Owner predicate (server/tenancy/tenancy.ts DATA_VALUE_OWNER_EXPR): a shared
    // reporting year must not leak other tenants' values into prompts.
    const dataRows = await approvedSectionValues(ctx.sql, ctx.orgId, section)

    const result = await draftNarrative(
      { framework, section, tone, data: { values: dataRows }, orgContext },
      { provider: gate.provider, locale: gate.locale },
    )
    if (!result.ok) throw aiProviderFailed(result.error)

    return {
      text: result.text,
      usage: { tokensIn: result.tokensIn, tokensOut: result.tokensOut, cached: result.cached },
      ...aiLabel(gate.locale, result),
    }
  },
})
