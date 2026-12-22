/**
 * AI provider layer.
 *
 * Every AI endpoint goes through here instead of calling a vendor SDK:
 *
 *   const gate = await aiGate(ctx)          // throws 403 ai_disabled / 503 ai_not_configured
 *   const result = await gate.provider.complete({ system, messages, maxTokens, json })
 *   return { …, ...aiLabel(gate.locale, result) }
 *
 * Providers (server/ai/providers/*):
 *   - anthropic          Claude via @anthropic-ai/sdk (ANTHROPIC_API_KEY,
 *                        optional ANTHROPIC_MODEL; default model id lives in
 *                        server/ai/providers/anthropic.ts)
 *   - openai_compatible  Mainland China models through an OpenAI-compatible
 *                        Chat Completions endpoint (LLM_CN_BASE_URL,
 *                        LLM_CN_API_KEY, LLM_CN_MODEL, LLM_CN_VISION_MODEL) —
 *                        Qwen on DashScope, DeepSeek, …
 *
 * Selection per org (org_settings, server/tenancy/orgSettings.ts):
 *   ai_provider set            → that provider
 *   else market 'cn'           → openai_compatible
 *   else                       → anthropic (pre-Phase-4 behaviour)
 *
 * Kill switches: org_settings.ai_enabled = false (403, code 'ai_disabled'),
 * and a deployment-wide AI_ENABLED=false env var (same 403).
 *
 * Labelling: AI output returned to clients carries `ai_generated: true` and a
 * localised `ai_label` (CAC 《人工智能生成合成内容标识办法》 explicit-label
 * requirement for generated text).
 */
import type { VercelRequest } from '@vercel/node'
import type { Sql } from '../platform/db.js'
import { AppError } from '../http/errors.js'
import { resolveLocale, t, type Locale } from '../i18n/messages.js'
import { loadOrgSettings, type OrgSettings, type AiProviderId } from '../tenancy/orgSettings.js'
import { createAnthropicProvider } from './providers/anthropic.js'
import { createOpenAiCompatibleProvider, openAiCompatibleOptionsFromEnv } from './providers/openaiCompatible.js'
import type { LlmProvider, LlmProviderId } from './providers/types.js'

export type {
  LlmProvider,
  LlmProviderId,
  LlmRequest,
  LlmResult,
  LlmMessage,
  LlmContentPart,
  LlmJsonSpec,
  LlmUsage,
} from './providers/types.js'
export { DEFAULT_ANTHROPIC_MODEL, anthropicModel } from './providers/anthropic.js'

type ProviderFactory = (id: LlmProviderId) => LlmProvider

const defaultFactory: ProviderFactory = (id) =>
  id === 'openai_compatible'
    ? createOpenAiCompatibleProvider(openAiCompatibleOptionsFromEnv())
    : createAnthropicProvider()

let factory: ProviderFactory = defaultFactory

/** Test hook — inject stub providers. Pass null to restore the real ones. */
export function setLlmProviderFactoryForTests(f: ProviderFactory | null): void {
  factory = f ?? defaultFactory
}

export function getProvider(id: LlmProviderId): LlmProvider {
  return factory(id)
}

/** Provider id for an org: explicit choice, else market default. */
export function selectProviderId(settings: Pick<OrgSettings, 'ai_provider' | 'market'>): AiProviderId {
  return settings.ai_provider ?? (settings.market === 'cn' ? 'openai_compatible' : 'anthropic')
}

export function aiGloballyEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const v = env.AI_ENABLED?.trim().toLowerCase()
  return !(v === 'false' || v === '0' || v === 'off')
}

/** What the settings UI shows about AI for this org. */
export function describeAiAvailability(settings: Pick<OrgSettings, 'ai_enabled' | 'ai_provider' | 'market'>) {
  const providerId = selectProviderId(settings)
  const provider = getProvider(providerId)
  return {
    enabled: settings.ai_enabled && aiGloballyEnabled(),
    disabled_reason: !aiGloballyEnabled()
      ? ('deployment' as const)
      : !settings.ai_enabled
        ? ('organisation' as const)
        : null,
    provider: providerId,
    provider_label: provider.label,
    model: provider.model || null,
    configured: provider.configured(),
    supports: provider.supports,
  }
}

export interface AiGate {
  provider: LlmProvider
  locale: Locale
  settings: OrgSettings
}

/** What aiGate needs from the request context (server/http/context.ts SessionContext). */
export interface AiGateContext {
  sql: Sql
  orgId: string
  req: Pick<VercelRequest, 'headers'>
  principal: { locale: string | null; readOnly?: { reason: string } | null }
}

/**
 * Per-request AI gate: loads org settings, resolves the caller's language
 * (user setting → Accept-Language → organisation market → en), enforces the
 * kill switches and checks the chosen provider is configured. Throws
 * 403 `ai_disabled` or 503 `ai_not_configured` (the missing variable is
 * logged, never sent). The shared public demo never calls a provider
 * (403 `demo_read_only`), whatever the HTTP method.
 */
export async function aiGate(ctx: AiGateContext): Promise<AiGate> {
  if (ctx.principal.readOnly?.reason === 'public_demo') throw new AppError(403, 'demo_read_only')
  const settings = await loadOrgSettings(ctx.sql, ctx.orgId)
  const locale = resolveLocale({
    userLocale: ctx.principal.locale,
    acceptLanguage: ctx.req.headers['accept-language'],
    market: settings.market,
  })
  if (!settings.ai_enabled || !aiGloballyEnabled()) {
    throw new AppError(403, 'ai_disabled', {
      log: settings.ai_enabled ? 'AI_ENABLED=false' : 'org_settings.ai_enabled=false',
    })
  }
  const provider = getProvider(selectProviderId(settings))
  if (!provider.configured()) throw new AppError(503, 'ai_not_configured', { log: provider.notConfiguredError })
  return { provider, locale, settings }
}

/**
 * 502 for a failed provider call. The provider's own error text (which can
 * carry upstream request ids, quota details or echoed input) goes to the
 * log only; the caller gets the stable code `ai_provider_failed`.
 */
export function aiProviderFailed(detail: string | undefined): AppError {
  return new AppError(502, 'ai_provider_failed', { log: detail ?? 'provider call failed' })
}

/** Mandatory-labelling fields spread into every AI response body. */
export function aiLabel(locale: Locale, result?: { provider?: LlmProviderId; model?: string } | null) {
  return {
    ai_generated: true as const,
    ai_label: t(locale, 'ai.label'),
    ai_provider: result?.provider ?? null,
    ai_model: result?.model ?? null,
    locale,
  }
}
