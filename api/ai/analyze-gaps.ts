/**
 * AI Gap Analysis — POST /api/ai/analyze-gaps
 *
 * Workiva's flagship "ESRS Intelligence" use case: chat asks "what's missing
 * for CSRD E1?" → Claude answers grounded in the org's actual questionnaire
 * items + data_value rows + framework requirements.
 *
 * Flow:
 *   1. Pull all questionnaire_item rows for the framework.
 *   2. Pull all data_value rows for this org + reportingYear matching those items.
 *   3. Compute coverage totals + per-item filled/missing/value snapshot.
 *   4. Call Claude with structured tool output (submit_gap_analysis).
 *   5. Persist to ai_gap_analyses so a repeat call within 1h in the same
 *      locale returns the cached row (unless regenerate:true). Cache key:
 *      (org, framework, year, locale); NULL locale on old rows = 'en'.
 *
 * Rate limit: 10/60s per org. Gated `analytics.view`.
 */
import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { log, describeError } from '../../server/http/log.js'
import { analyseGaps, type GapAnalysisContext, type GapAnalysisDisclosure } from '../../server/ai/claude.js'
import { aiGate, aiLabel, aiProviderFailed } from '../../server/ai/llm.js'
import {
  frameworkDisclosures,
  insertGapAnalysis,
  orgGrounding,
  orgItemValues,
  recentGapAnalysis,
  type GapAnalysisRecord,
  type ItemValue,
} from '../../server/ai/repo.js'

const CACHE_TTL_MINUTES = 60

const body = z.object({
  frameworkId: z.string().min(1).max(40),
  reportingYear: z.number().int().min(2000).max(2100),
  question: z.string().min(1).max(2000),
  scope: z.enum(['gaps', 'coverage', 'quality', 'custom']).optional(),
  regenerate: z.boolean().optional(),
})

const FILLED_STATUSES = new Set(['submitted', 'reviewed', 'approved', 'published'])
const IN_PROGRESS_STATUSES = new Set(['draft', 'rejected'])

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'analytics.view',
  body,
  handler: async (ctx) => {
    const gate = await aiGate(ctx)
    const locale = gate.locale
    await ctx.rateLimit({ key: `ai-gaps:${ctx.orgId}`, windowSeconds: 60, max: 10 })

    const { frameworkId, reportingYear, question, scope, regenerate } = ctx.body
    const sql = ctx.sql
    const orgId = ctx.orgId

    // ── Cache lookup ────────────────────────────────────────────
    // Any analysis for (org, framework, year, locale) within CACHE_TTL_MINUTES.
    // The question may differ between calls; the coverage state drives the
    // answer and spend stays predictable. `regenerate: true` bypasses.
    if (!regenerate) {
      const hit = await recentGapAnalysis(sql, {
        orgId,
        frameworkId,
        reportingYear,
        locale,
        ttlMinutes: CACHE_TTL_MINUTES,
      })
      if (hit?.raw_response) {
        return {
          analysis: hit.raw_response,
          cached: true,
          generatedAt: hit.created_at,
          usage: {
            tokensIn: hit.tokens_in ?? 0,
            tokensOut: hit.tokens_out ?? 0,
            cached: hit.cached_tokens ?? 0,
          },
          ...aiLabel(locale, { model: hit.model ?? undefined }),
        }
      }
    }

    // ── Required disclosures + current data ─────────────────────
    const qiRows = await frameworkDisclosures(sql, frameworkId)
    if (qiRows.length === 0) {
      throw httpError.notFound('framework_disclosures_not_found', { params: { framework: frameworkId } })
    }

    // data_value rows for this org + year matching these items (zero filled
    // when the org has no reporting_year row yet).
    const dvRows = await orgItemValues(
      sql,
      orgId,
      reportingYear,
      qiRows.map((r) => r.id),
    )

    const dvByQi = new Map<string, ItemValue>()
    for (const r of dvRows) dvByQi.set(r.questionnaire_item_id, r)

    let filledCount = 0
    let inProgressCount = 0
    const disclosures: GapAnalysisDisclosure[] = qiRows.map((r) => {
      const dv = dvByQi.get(r.id) ?? null
      const status = dv?.status ?? null
      const valueRaw = dv?.value
      const value = valueRaw == null ? null : typeof valueRaw === 'number' ? valueRaw : Number(valueRaw)
      const evCount = dv ? Number(dv.evidence_count ?? 0) : 0
      const isFilled = status != null && FILLED_STATUSES.has(status) && value != null
      const isInProgress = status != null && (IN_PROGRESS_STATUSES.has(status) || (value != null && !isFilled))
      if (isFilled) filledCount++
      else if (isInProgress) inProgressCount++
      return {
        id: r.id,
        code: r.gri_code,
        lineItem: r.line_item,
        unit: r.unit,
        scope_split: r.scope_split,
        default_workflow_role: r.default_workflow_role,
        filled: isFilled,
        status,
        value,
        has_evidence: evCount > 0,
      }
    })

    const totals = {
      required: disclosures.length,
      filled: filledCount,
      inProgress: inProgressCount,
      missing: disclosures.length - filledCount - inProgressCount,
    }

    // Organisation context (control plane).
    const org = (await orgGrounding(ctx.db, orgId)) ?? { name: 'Your organisation', industry: null, country: null }

    const analysisContext: GapAnalysisContext = {
      framework: { id: frameworkId, code: frameworkId.toUpperCase(), name: frameworkId },
      reportingYear,
      organisation: {
        name: org.name,
        industry: org.industry ?? undefined,
        country: org.country ?? undefined,
      },
      question,
      scope,
      totals,
      disclosures,
    }

    // ── Model call ──────────────────────────────────────────────
    const result = await analyseGaps(analysisContext, { provider: gate.provider, locale })
    if (!result.ok || !result.result) throw aiProviderFailed(result.error)
    const analysis = result.result

    // ── Persist (non-fatal) ─────────────────────────────────────
    let savedId: string | null = null
    const model = result.model ?? gate.provider.model
    const createdBy = ctx.userId
    const record: GapAnalysisRecord = {
      orgId,
      frameworkId,
      reportingYear,
      question,
      summary: analysis.summary,
      missingCount: analysis.missingCount,
      analysis,
      model,
      tokensIn: result.tokensIn ?? 0,
      tokensOut: result.tokensOut ?? 0,
      cachedTokens: result.cached ?? 0,
      createdBy,
      locale,
      providerId: gate.provider.id,
    }
    try {
      try {
        savedId = await insertGapAnalysis(sql, record)
      } catch (err) {
        // locale/provider columns not migrated on this database.
        log.warn('ai_gap_analysis_locale_column_missing', { requestId: ctx.requestId, ...describeError(err) })
        savedId = await insertGapAnalysis(sql, record, { legacyColumns: true })
      }
    } catch (err) {
      log.error('ai_gap_analysis_persist_failed', { requestId: ctx.requestId, ...describeError(err) })
    }

    return {
      id: savedId,
      analysis,
      cached: false,
      generatedAt: new Date().toISOString(),
      coverage: totals,
      usage: {
        tokensIn: result.tokensIn ?? 0,
        tokensOut: result.tokensOut ?? 0,
        cached: result.cached ?? 0,
      },
      ...aiLabel(locale, result),
    }
  },
})
