/**
 * The wrapper every AI route runs in.
 *
 *   return withAi(ctx, { feature: 'draft' }, async (ai) => {
 *     const r = await ai.provider.complete({ … })
 *     ai.about('report_section', sectionId)
 *     return { …, ...ai.label(r) }
 *   })
 *
 * In order:
 *   1. the access gate (server/ai/llm.ts aiGate): kill switches, provider
 *      configured, expired trial, public demo;
 *   2. request limits per user and per organisation, per feature, per minute
 *      (demo visitors: per IP). They fail closed: when the counter store is
 *      down no model is called;
 *   3. the daily token budget (server/ai/usage.ts);
 *   4. the handler, with a provider that counts tokens across every call;
 *   5. afterwards, if a model was called: one `ai_usage` row and one
 *      `audit_log` entry (`ai.<feature>`, with provider, model, tokens and
 *      outcome; never prompt or answer text). Demo visitors share personas,
 *      so their runs are metered but not written to the demo's audit trail.
 *
 * A handler that answers from a cache calls no model, so it costs no budget
 * and leaves no usage row.
 */
import type { VercelRequest } from '@vercel/node'
import type { Sql } from '../platform/db.js'
import type { RateLimit } from '../platform/rateLimit.js'
import { audit } from '../platform/audit.js'
import { AppError } from '../http/errors.js'
import type { Locale } from '../i18n/messages.js'
import type { OrgSettings } from '../tenancy/orgSettings.js'
import { aiGate, aiLabel, type AiGateContext } from './llm.js'
import {
  addUsage,
  ZERO_USAGE,
  type LlmProvider,
  type LlmProviderId,
  type LlmResult,
  type LlmUsage,
} from './providers/types.js'
import { assertWithinBudget, recordUsage, type AiFeature, type AiOutcome } from './usage.js'

/** Requests per minute. */
export interface AiLimits {
  perUser: number
  perOrg: number
}

export const AI_LIMITS: Record<AiFeature, AiLimits> = {
  assistant: { perUser: 12, perOrg: 60 },
  draft: { perUser: 10, perOrg: 20 },
  explain_value: { perUser: 15, perOrg: 40 },
  review_summary: { perUser: 15, perOrg: 40 },
  gap_analysis: { perUser: 5, perOrg: 10 },
  anomaly_narrative: { perUser: 15, perOrg: 30 },
  evidence_extraction: { perUser: 10, perOrg: 10 },
  ef_match: { perUser: 20, perOrg: 30 },
}

/** Public demo, per visitor IP: a short burst limit and a daily cap. */
export const DEMO_AI_LIMITS = { per10Minutes: 6, perDay: 30 } as const

/** What withAi needs from the route context (server/http/context.ts SessionContext). */
export interface AiContext extends AiGateContext {
  req: Pick<VercelRequest, 'headers'>
  userId: string | null
  principal: AiGateContext['principal'] & { sub: string }
  ip: string
  requestId: string
  rateLimit(limit: RateLimit): Promise<void>
  sql: Sql
}

export interface AiSession {
  /** The organisation's provider; every call through it is metered. */
  provider: LlmProvider
  locale: Locale
  settings: OrgSettings
  /** A public-demo visitor using the read-only assistant. */
  demo: boolean
  /** Tokens used so far in this request. */
  usage(): LlmUsage
  /** The statutory label fields for the response body. */
  label(result?: { provider?: LlmProviderId; model?: string } | null): ReturnType<typeof aiLabel>
  /** What the request was about, for the audit entry (ids and counts only). */
  about(resourceType: string, resourceId?: string | null, details?: Record<string, unknown>): void
  /** Mark the outcome when the handler returns normally but the run did not succeed. */
  outcome(status: AiOutcome): void
}

export interface WithAiOptions {
  feature: AiFeature
  /** The read-only assistant: the only feature PUBLIC_DEMO_AI=on opens to demo visitors. */
  demoAssistant?: boolean
}

interface Meter {
  usage: LlmUsage
  calls: number
  model: string | null
  failed: number
  refused: boolean
  aborted: boolean
}

function metered(provider: LlmProvider, meter: Meter): LlmProvider {
  const seen = (r: LlmResult): LlmResult => {
    meter.calls++
    meter.usage = addUsage(meter.usage, r.usage)
    meter.model = r.model || meter.model
    if (!r.ok) {
      meter.failed++
      if (r.code === 'refused') meter.refused = true
      if (r.code === 'aborted') meter.aborted = true
    }
    return r
  }
  return {
    id: provider.id,
    model: provider.model,
    label: provider.label,
    notConfiguredError: provider.notConfiguredError,
    supports: provider.supports,
    configured: () => provider.configured(),
    complete: async (req) => seen(await provider.complete(req)),
    stream: async (req, onEvent) => seen(await provider.stream(req, onEvent)),
  }
}

async function applyLimits(ctx: AiContext, feature: AiFeature, demo: boolean): Promise<void> {
  if (demo) {
    // Visitors share personas, so the person is the IP address.
    await ctx.rateLimit({
      key: `ai-demo:ip:${ctx.ip}`,
      windowSeconds: 600,
      max: DEMO_AI_LIMITS.per10Minutes,
      failClosed: true,
    })
    await ctx.rateLimit({
      key: `ai-demo:day:${ctx.ip}`,
      windowSeconds: 86_400,
      max: DEMO_AI_LIMITS.perDay,
      failClosed: true,
    })
    return
  }
  const limits = AI_LIMITS[feature]
  await ctx.rateLimit({
    key: `ai:${feature}:u:${ctx.userId ?? ctx.principal.sub}`,
    windowSeconds: 60,
    max: limits.perUser,
    failClosed: true,
  })
  await ctx.rateLimit({ key: `ai:${feature}:o:${ctx.orgId}`, windowSeconds: 60, max: limits.perOrg, failClosed: true })
}

export async function withAi<T>(ctx: AiContext, opts: WithAiOptions, fn: (ai: AiSession) => Promise<T>): Promise<T> {
  const gate = await aiGate(ctx, { demoAssistant: opts.demoAssistant })
  await applyLimits(ctx, opts.feature, gate.demo)
  await assertWithinBudget(ctx.sql, ctx.orgId, { demo: gate.demo })

  const meter: Meter = { usage: ZERO_USAGE, calls: 0, model: null, failed: 0, refused: false, aborted: false }
  const provider = metered(gate.provider, meter)
  let resource: { type: string; id: string | null; details: Record<string, unknown> } = {
    type: 'ai',
    id: null,
    details: {},
  }
  let declared: AiOutcome | null = null
  const session: AiSession = {
    provider,
    locale: gate.locale,
    settings: gate.settings,
    demo: gate.demo,
    usage: () => meter.usage,
    label: (result) => aiLabel(gate.locale, result ?? { provider: provider.id, model: meter.model ?? provider.model }),
    about: (type, id, details) => {
      resource = { type, id: id ?? null, details: { ...resource.details, ...details } }
    },
    outcome: (status) => {
      declared = status
    },
  }

  let threw: unknown = null
  try {
    return await fn(session)
  } catch (err) {
    threw = err ?? new Error('unknown')
    throw err
  } finally {
    if (meter.calls > 0) {
      const status: AiOutcome =
        declared ??
        (meter.aborted ? 'aborted' : meter.refused ? 'refused' : threw || meter.failed === meter.calls ? 'error' : 'ok')
      await recordUsage(ctx.sql, {
        orgId: ctx.orgId,
        userId: ctx.userId,
        feature: opts.feature,
        provider: provider.id,
        model: meter.model ?? provider.model,
        usage: meter.usage,
        calls: meter.calls,
        status,
        requestId: ctx.requestId,
        demo: gate.demo,
      })
      if (!gate.demo) {
        await audit({
          orgId: ctx.orgId,
          userId: ctx.userId,
          action: `ai.${opts.feature}`,
          resourceType: resource.type,
          resourceId: resource.id,
          details: {
            ...resource.details,
            provider: provider.id,
            model: meter.model ?? provider.model,
            tokens_in: meter.usage.tokensIn,
            tokens_out: meter.usage.tokensOut,
            cached_tokens: meter.usage.cached,
            calls: meter.calls,
            status,
            error_code: threw instanceof AppError ? threw.code : undefined,
            request_id: ctx.requestId,
            ai_generated: true,
          },
          ip: ctx.ip || null,
        })
      }
    }
  }
}
