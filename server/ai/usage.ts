/**
 * AI usage ledger and the daily token budget (table `ai_usage`, migration
 * 0508). One row per AI request that reached a model: who, which feature,
 * provider and model, tokens, outcome. The rows are what the budget counts.
 *
 * Budget: an organisation may spend a fixed number of tokens (input + output
 * + cache reads) per UTC day across all AI features.
 *   AI_DAILY_TOKEN_BUDGET             deployment default (2,000,000; `unlimited` turns it off)
 *   org_settings.ai_daily_token_budget  per-organisation override (NULL = the default)
 *   PUBLIC_DEMO_AI_DAILY_TOKEN_BUDGET the whole public demo, all visitors together (250,000)
 * The check runs before the provider call, so one request can overshoot by its
 * own size. It fails closed: when the ledger cannot be read, no model is called.
 */
import type { Sql } from '../platform/db.js'
import { AppError } from '../http/errors.js'
import { describeError, log } from '../http/log.js'
import type { LlmProviderId, LlmUsage } from './providers/types.js'

export const AI_FEATURES = [
  'assistant',
  'draft',
  'explain_value',
  'review_summary',
  'gap_analysis',
  'anomaly_narrative',
  'evidence_extraction',
  'ef_match',
] as const
export type AiFeature = (typeof AI_FEATURES)[number]

export const DEFAULT_DAILY_TOKEN_BUDGET = 2_000_000
export const DEFAULT_DEMO_DAILY_TOKEN_BUDGET = 250_000

type Env = Record<string, string | undefined>

function positiveInt(raw: string | undefined): number | null {
  const n = Number(raw?.trim())
  return Number.isInteger(n) && n > 0 ? n : null
}

/** Deployment default: tokens per organisation per UTC day; null = no budget. */
export function deploymentDailyBudget(env: Env = process.env): number | null {
  if (env.AI_DAILY_TOKEN_BUDGET?.trim().toLowerCase() === 'unlimited') return null
  return positiveInt(env.AI_DAILY_TOKEN_BUDGET) ?? DEFAULT_DAILY_TOKEN_BUDGET
}

export function demoDailyBudget(env: Env = process.env): number {
  return positiveInt(env.PUBLIC_DEMO_AI_DAILY_TOKEN_BUDGET) ?? DEFAULT_DEMO_DAILY_TOKEN_BUDGET
}

export interface BudgetState {
  /** Tokens allowed today; null = unlimited. */
  limit: number | null
  used: number
  /** null when unlimited. */
  remaining: number | null
  /** ISO time of the next reset (00:00 UTC). */
  resetsAt: string
}

function nextUtcMidnight(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString()
}

/** Today's spend and limit for the organisation. Throws when the ledger cannot be read. */
export async function budgetState(
  sql: Sql,
  orgId: string,
  opts: { demo?: boolean; now?: Date; env?: Env } = {},
): Promise<BudgetState> {
  const now = opts.now ?? new Date()
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
  const rows = (await sql`
    SELECT (SELECT to_jsonb(s) ->> 'ai_daily_token_budget' FROM org_settings s WHERE s.org_id = ${orgId}) AS budget,
           COALESCE((SELECT SUM(u.tokens_in + u.tokens_out + u.cached_tokens)
                       FROM ai_usage u
                      WHERE u.org_id = ${orgId} AND u.created_at >= ${dayStart}::timestamptz), 0)::bigint AS used
  `) as Array<{ budget: string | null; used: string | number | null }>
  const row = rows.at(0)
  const used = Number(row?.used ?? 0)
  const override = positiveInt(row?.budget ?? undefined)
  const limit = opts.demo ? demoDailyBudget(opts.env) : (override ?? deploymentDailyBudget(opts.env))
  return {
    limit,
    used,
    remaining: limit == null ? null : Math.max(0, limit - used),
    resetsAt: nextUtcMidnight(now),
  }
}

/** 429 `ai_budget_exceeded` when today's budget is spent; 503 when the ledger is unreadable. */
export async function assertWithinBudget(
  sql: Sql,
  orgId: string,
  opts: { demo?: boolean; now?: Date; env?: Env } = {},
): Promise<BudgetState> {
  let state: BudgetState
  try {
    state = await budgetState(sql, orgId, opts)
  } catch (err) {
    throw new AppError(503, 'unavailable', { log: `ai budget unreadable: ${describeError(err).error}` })
  }
  if (state.limit != null && state.used >= state.limit) {
    const retryAfter = Math.max(1, Math.ceil((Date.parse(state.resetsAt) - (opts.now ?? new Date()).getTime()) / 1000))
    throw new AppError(429, 'ai_budget_exceeded', {
      details: { resetsAt: state.resetsAt },
      headers: { 'Retry-After': String(retryAfter) },
      log: `ai budget spent: ${state.used}/${state.limit}`,
    })
  }
  return state
}

export type AiOutcome = 'ok' | 'error' | 'refused' | 'aborted'

export interface UsageRecord {
  orgId: string
  userId: string | null
  feature: AiFeature
  provider: LlmProviderId
  model: string
  usage: LlmUsage
  calls: number
  status: AiOutcome
  requestId: string
  demo: boolean
}

/** Append one usage row. Never throws: a ledger failure is logged and the answer is still returned. */
export async function recordUsage(sql: Sql, r: UsageRecord): Promise<void> {
  try {
    await sql`
      INSERT INTO ai_usage
        (org_id, user_id, feature, provider, model, tokens_in, tokens_out, cached_tokens, calls, status, request_id, is_demo)
      VALUES
        (${r.orgId}, ${r.userId}, ${r.feature}, ${r.provider}, ${r.model},
         ${r.usage.tokensIn}, ${r.usage.tokensOut}, ${r.usage.cached}, ${r.calls}, ${r.status}, ${r.requestId}, ${r.demo})
    `
  } catch (err) {
    log.error('ai_usage_record_failed', { requestId: r.requestId, feature: r.feature, ...describeError(err) })
  }
}
