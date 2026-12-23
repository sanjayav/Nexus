/**
 * The wrapper every AI route runs in (server/ai/session.ts): the gate (AI
 * off, not configured, expired trial, public demo with and without
 * PUBLIC_DEMO_AI), per-user / per-organisation limits that fail closed, the
 * daily token budget, the usage row and the audit entry. A scripted provider
 * stands in for the model; SQL is recorded, never run.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { makeFakeSql, mockReq, type FakeSql } from '../unit/fake-sql'
import { fakeProvider, failResult, okResult } from './ai-fakes'

let fakeSql: FakeSql
vi.mock('../../../server/platform/db', async (orig) => ({ ...(await orig<object>()), getDb: () => fakeSql }))

import { AppError, httpError } from '../../../server/http/errors'
import { consumeRateLimit, type RateLimit } from '../../../server/platform/rateLimit'
import { aiDeploymentStatus, aiGate, setLlmProviderFactoryForTests } from '../../../server/ai/llm'
import { AI_LIMITS, DEMO_AI_LIMITS, withAi, type AiContext } from '../../../server/ai/session'
import { AI_RUN_DEADLINE_MS, deadlineExceeded } from '../../../server/ai/deadline'
import type { LlmProvider, LlmRequest, LlmResult } from '../../../server/ai/providers/types'
import {
  DEFAULT_DAILY_TOKEN_BUDGET,
  assertWithinBudget,
  budgetState,
  demoDailyBudget,
  deploymentDailyBudget,
  recordUsage,
} from '../../../server/ai/usage'
import { DEMO_READ_ONLY_ALLOWLIST, allowedWhenReadOnly, publicDemoAiEnabled } from '../../../server/auth/principal'

/** What node-postgres raises: a SQLSTATE and a severity. */
const pgError = (code: string, message: string, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(message), { code, severity: 'ERROR', ...extra })

interface World {
  /** The ledger table has not been created yet (deployed ahead of migration 0508). */
  usageTableMissing: boolean
  /** `ai_usage.user_id` cannot reference the user (the user row is in another database). */
  userRowMissing: boolean
  settings: Record<string, unknown> | null
  usedToday: number
  orgBudget: string | null
  rateCounts: Map<string, number>
  rateStoreDown: boolean
  ledgerDown: boolean
  usageWriteDown: boolean
}
let world: World
const limits: RateLimit[] = []

function ctxOf(
  over: { readOnly?: { reason: string; trialEndsAt?: string | null } | null; ip?: string } = {},
): AiContext {
  return {
    sql: fakeSql as never,
    orgId: 'org-a',
    userId: 'user-1',
    req: mockReq({ headers: { 'accept-language': 'en' } }),
    principal: { locale: null, sub: 'user-1', readOnly: over.readOnly ?? null },
    ip: over.ip ?? '203.0.113.7',
    requestId: 'req-1',
    // What the HTTP kernel does with a limit (server/http/route.ts).
    rateLimit: async (limit) => {
      limits.push(limit)
      const r = await consumeRateLimit(limit, fakeSql as never)
      if (r.allowed) return
      if (r.reason === 'store_unavailable') throw new AppError(503, 'unavailable')
      throw httpError.tooManyRequests(r.retryAfter)
    },
  }
}

const inserts = (table: string) => fakeSql.calls.filter((c) => c.q.startsWith(`INSERT INTO ${table}`))

beforeEach(() => {
  limits.length = 0
  world = {
    usageTableMissing: false,
    userRowMissing: false,
    settings: null,
    usedToday: 0,
    orgBudget: null,
    rateCounts: new Map(),
    rateStoreDown: false,
    ledgerDown: false,
    usageWriteDown: false,
  }
  fakeSql = makeFakeSql((q, values) => {
    if (q.startsWith('SELECT org_id, market')) return world.settings ? [world.settings] : []
    if (q.startsWith('INSERT INTO rate_limit_buckets')) {
      if (world.rateStoreDown) throw new Error('connection refused')
      const key = String(values[0])
      const count = (world.rateCounts.get(key) ?? 0) + 1
      world.rateCounts.set(key, count)
      return [{ count }]
    }
    if (world.usageTableMissing && /\bai_usage\b/.test(q))
      throw pgError('42P01', 'relation "ai_usage" does not exist', { routine: 'parserOpenTable' })
    if (q.startsWith('INSERT INTO ai_usage') && world.usageWriteDown) throw new Error('disk full')
    if (q.startsWith('INSERT INTO ai_usage') && world.userRowMissing && values[1] !== null)
      throw pgError('23503', 'insert or update on table "ai_usage" violates foreign key constraint', {
        constraint: 'ai_usage_user_id_fkey',
      })
    if (q.includes('0::bigint AS used')) return [{ budget: world.orgBudget, used: 0 }]
    if (q.includes('FROM ai_usage u')) {
      if (world.ledgerDown) throw new Error('relation "ai_usage" does not exist')
      return [{ budget: world.orgBudget, used: world.usedToday }]
    }
    return []
  })
  delete process.env.AI_ENABLED
  delete process.env.PUBLIC_DEMO_AI
  delete process.env.AI_DAILY_TOKEN_BUDGET
  delete process.env.PUBLIC_DEMO_AI_DAILY_TOKEN_BUDGET
})
afterEach(() => {
  setLlmProviderFactoryForTests(null)
  delete process.env.PUBLIC_DEMO_AI
})

describe('gate', () => {
  it('refuses when AI is off for the organisation or the deployment, and when the provider has no credentials', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    world.settings = { org_id: 'org-a', market: 'global', ai_enabled: false }
    await expect(withAi(ctxOf(), { feature: 'draft' }, async () => 1)).rejects.toMatchObject({
      status: 403,
      code: 'ai_disabled',
    })
    world.settings = null
    process.env.AI_ENABLED = 'off'
    await expect(withAi(ctxOf(), { feature: 'draft' }, async () => 1)).rejects.toMatchObject({
      status: 403,
      code: 'ai_disabled',
    })
    delete process.env.AI_ENABLED
    setLlmProviderFactoryForTests(() => fakeProvider(okResult(), { configured: false }).provider)
    await expect(withAi(ctxOf(), { feature: 'draft' }, async () => 1)).rejects.toMatchObject({
      status: 503,
      code: 'ai_not_configured',
    })
    // Nothing was counted or metered for a refused request.
    expect(limits).toEqual([])
    expect(inserts('ai_usage')).toEqual([])
  })

  it('an expired trial never reaches a model: 402 with the trial end date', async () => {
    setLlmProviderFactoryForTests(() => fakeProvider(okResult()).provider)
    const err = await aiGate(ctxOf({ readOnly: { reason: 'trial_expired', trialEndsAt: '2026-11-01' } })).catch(
      (e: unknown) => e,
    )
    expect(err).toMatchObject({ status: 402, code: 'trial_expired', details: { trialEndsAt: '2026-11-01' } })
  })

  it('the public demo is refused by default, for every feature', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    const demo = ctxOf({ readOnly: { reason: 'public_demo' } })
    for (const demoAssistant of [false, true]) {
      await expect(
        withAi(demo, { feature: 'assistant', demoAssistant }, async (ai) =>
          ai.provider.complete({ system: 's', maxTokens: 1, messages: [] }),
        ),
      ).rejects.toMatchObject({
        status: 403,
        code: 'demo_read_only',
      })
    }
    expect(fake.calls).toHaveLength(0)
    expect(publicDemoAiEnabled({})).toBe(false)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/ai/assistant' }, 'public_demo')).toBe(false)
  })

  it('PUBLIC_DEMO_AI=on opens only the read-only assistant, per IP and without an audit entry', async () => {
    process.env.PUBLIC_DEMO_AI = 'on'
    const fake = fakeProvider(okResult({ text: 'answer', usage: { tokensIn: 100, tokensOut: 20, cached: 0 } }))
    setLlmProviderFactoryForTests(() => fake.provider)
    const demo = ctxOf({ readOnly: { reason: 'public_demo' }, ip: '198.51.100.9' })

    // Every other AI feature stays refused, flag or not.
    await expect(withAi(demo, { feature: 'draft' }, async () => 1)).rejects.toMatchObject({ code: 'demo_read_only' })
    await expect(withAi(demo, { feature: 'evidence_extraction' }, async () => 1)).rejects.toMatchObject({
      code: 'demo_read_only',
    })

    const out = await withAi(demo, { feature: 'assistant', demoAssistant: true }, async (ai) => {
      expect(ai.demo).toBe(true)
      return ai.provider.complete({ system: 's', maxTokens: 1, messages: [{ role: 'user', content: 'q' }] })
    })
    expect(out.ok).toBe(true)
    // Visitors share personas: the limit is on the address, fail-closed, burst and daily.
    expect(limits).toEqual([
      { key: 'ai-demo:ip:198.51.100.9', windowSeconds: 600, max: DEMO_AI_LIMITS.per10Minutes, failClosed: true },
      { key: 'ai-demo:day:198.51.100.9', windowSeconds: 86_400, max: DEMO_AI_LIMITS.perDay, failClosed: true },
    ])
    const usage = inserts('ai_usage')
    expect(usage).toHaveLength(1)
    expect(usage[0].values).toContain(true) // is_demo
    // Metered, but nothing lands in the demo organisation's audit trail.
    expect(inserts('audit_log')).toEqual([])

    // The route gate lets exactly that one mutation through, and only while the flag is on.
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/ai/assistant' }, 'public_demo')).toBe(true)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/ai/draft' }, 'public_demo')).toBe(false)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/ai/insert-draft' }, 'public_demo')).toBe(false)
    expect(allowedWhenReadOnly({ method: 'DELETE', url: '/api/ai/assistant' }, 'public_demo')).toBe(false)
    // An expired trial is not the demo: the flag changes nothing for it.
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/ai/assistant' }, 'trial_expired')).toBe(false)
    expect(DEMO_READ_ONLY_ALLOWLIST.map((a) => a.path)).not.toContain('/api/ai/assistant')
    for (const v of ['ON', ' on ']) expect(publicDemoAiEnabled({ PUBLIC_DEMO_AI: v })).toBe(true)
    for (const v of ['true', '1', 'yes', 'off', '']) expect(publicDemoAiEnabled({ PUBLIC_DEMO_AI: v })).toBe(false)
  })

  it('the demo budget is the small shared one, whatever the organisation setting says', async () => {
    process.env.PUBLIC_DEMO_AI = 'on'
    setLlmProviderFactoryForTests(() => fakeProvider(okResult()).provider)
    world.orgBudget = '999999999'
    world.usedToday = demoDailyBudget()
    await expect(
      withAi(
        ctxOf({ readOnly: { reason: 'public_demo' } }),
        { feature: 'assistant', demoAssistant: true },
        async () => 1,
      ),
    ).rejects.toMatchObject({ status: 429, code: 'ai_budget_exceeded' })
    expect(demoDailyBudget({ PUBLIC_DEMO_AI_DAILY_TOKEN_BUDGET: '5000' })).toBe(5000)
  })
})

describe('limits', () => {
  it('counts per user and per organisation, per feature, and refuses the request over the limit', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    await withAi(ctxOf(), { feature: 'gap_analysis' }, async () => 1)
    expect(limits).toEqual([
      { key: 'ai:gap_analysis:u:user-1', windowSeconds: 60, max: AI_LIMITS.gap_analysis.perUser, failClosed: true },
      { key: 'ai:gap_analysis:o:org-a', windowSeconds: 60, max: AI_LIMITS.gap_analysis.perOrg, failClosed: true },
    ])
    world.rateCounts.set('ai:gap_analysis:u:user-1', AI_LIMITS.gap_analysis.perUser)
    const err = await withAi(ctxOf(), { feature: 'gap_analysis' }, async () => 1).catch((e: unknown) => e)
    expect(err).toMatchObject({ status: 429, code: 'rate_limited' })
    expect((err as AppError).headers).toEqual({ 'Retry-After': '60' })
    // Another feature has its own counters.
    await expect(withAi(ctxOf(), { feature: 'draft' }, async () => 2)).resolves.toBe(2)
  })

  it('fails closed: no model call when the counter store is down', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    world.rateStoreDown = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(
      withAi(ctxOf(), { feature: 'draft' }, (ai) => ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })),
    ).rejects.toMatchObject({ status: 503 })
    quiet.mockRestore()
    expect(fake.calls).toHaveLength(0)
  })
})

describe('daily token budget', () => {
  it('defaults, the deployment override and the per-organisation override', async () => {
    expect(deploymentDailyBudget({})).toBe(DEFAULT_DAILY_TOKEN_BUDGET)
    expect(deploymentDailyBudget({ AI_DAILY_TOKEN_BUDGET: '50000' })).toBe(50_000)
    expect(deploymentDailyBudget({ AI_DAILY_TOKEN_BUDGET: 'unlimited' })).toBeNull()
    expect(deploymentDailyBudget({ AI_DAILY_TOKEN_BUDGET: 'nonsense' })).toBe(DEFAULT_DAILY_TOKEN_BUDGET)
    world.usedToday = 1200
    const now = new Date('2026-12-22T15:30:00Z')
    expect(await budgetState(fakeSql as never, 'org-a', { now, env: {} })).toEqual({
      limit: DEFAULT_DAILY_TOKEN_BUDGET,
      used: 1200,
      remaining: DEFAULT_DAILY_TOKEN_BUDGET - 1200,
      resetsAt: '2026-12-23T00:00:00.000Z',
    })
    world.orgBudget = '1000'
    expect(await budgetState(fakeSql as never, 'org-a', { now, env: {} })).toMatchObject({ limit: 1000, remaining: 0 })
    expect(
      await budgetState(fakeSql as never, 'org-a', { now, env: { AI_DAILY_TOKEN_BUDGET: 'unlimited' } }),
    ).toMatchObject({
      limit: 1000,
    })
    world.orgBudget = null
    expect(
      await budgetState(fakeSql as never, 'org-a', { now, env: { AI_DAILY_TOKEN_BUDGET: 'unlimited' } }),
    ).toMatchObject({
      limit: null,
      remaining: null,
    })
    // The day starts at 00:00 UTC.
    const read = fakeSql.calls.filter((c) => c.q.includes('FROM ai_usage u')).at(-1)!
    expect(read.values).toContain('2026-12-22T00:00:00.000Z')
  })

  it('a spent budget refuses before any model call, with the reset time', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    world.orgBudget = '5000'
    world.usedToday = 5000
    const err = await withAi(ctxOf(), { feature: 'assistant' }, (ai) =>
      ai.provider.complete({ system: 's', maxTokens: 1, messages: [] }),
    ).catch((e: unknown) => e)
    expect(err).toMatchObject({ status: 429, code: 'ai_budget_exceeded' })
    expect((err as AppError).details).toHaveProperty('resetsAt')
    expect(Number((err as AppError).headers?.['Retry-After'])).toBeGreaterThan(0)
    expect(fake.calls).toHaveLength(0)
    expect(inserts('ai_usage')).toEqual([])
  })

  it('fails closed when the ledger cannot be read', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    world.ledgerDown = true
    await expect(withAi(ctxOf(), { feature: 'draft' }, async () => 1)).rejects.toMatchObject({
      status: 503,
      code: 'unavailable',
    })
    expect(fake.calls).toHaveLength(0)
  })
})

describe('usage row and audit entry', () => {
  it('records tokens across every provider call of the request, and what it was about', async () => {
    const fake = fakeProvider([
      okResult({ text: 'a', usage: { tokensIn: 100, tokensOut: 10, cached: 50 }, model: 'claude-opus-5-5' }),
      okResult({ text: 'b', usage: { tokensIn: 30, tokensOut: 5, cached: 0 }, model: 'claude-opus-5-5' }),
    ])
    setLlmProviderFactoryForTests(() => fake.provider)
    const body = await withAi(ctxOf(), { feature: 'review_summary' }, async (ai) => {
      await ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })
      await ai.provider.stream({ system: 's', maxTokens: 1, messages: [] }, () => undefined)
      ai.about('assignment', 'asg-1', { row_version: 4 })
      return { usage: ai.usage(), ...ai.label() }
    })
    expect(body).toMatchObject({
      usage: { tokensIn: 130, tokensOut: 15, cached: 50 },
      ai_generated: true,
      ai_label: 'AI-generated content — review before use',
      ai_provider: 'anthropic',
      ai_model: 'claude-opus-5-5',
      locale: 'en',
    })
    const usage = inserts('ai_usage')
    expect(usage).toHaveLength(1)
    expect(usage[0].values).toEqual([
      'org-a',
      'user-1',
      'review_summary',
      'anthropic',
      'claude-opus-5-5',
      130,
      15,
      50,
      2,
      'ok',
      'req-1',
      false,
    ])
    const audit = inserts('audit_log')
    expect(audit).toHaveLength(1)
    expect(audit[0].values.slice(0, 5)).toEqual(['org-a', 'user-1', 'ai.review_summary', 'assignment', 'asg-1'])
    const details = JSON.parse(String(audit[0].values[5]))
    expect(details).toMatchObject({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      tokens_in: 130,
      tokens_out: 15,
      cached_tokens: 50,
      calls: 2,
      status: 'ok',
      row_version: 4,
      request_id: 'req-1',
      ai_generated: true,
    })
    expect(audit[0].values[6]).toBe('203.0.113.7')
  })

  it('a failed or refused run is still metered and audited with its outcome', async () => {
    setLlmProviderFactoryForTests(
      () => fakeProvider(failResult('refused', { usage: { tokensIn: 40, tokensOut: 0, cached: 0 } })).provider,
    )
    await expect(
      withAi(ctxOf(), { feature: 'draft' }, async (ai) => {
        const r = await ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })
        if (!r.ok) throw httpError.unprocessable('ai_refused')
        return r
      }),
    ).rejects.toMatchObject({ status: 422, code: 'ai_refused' })
    expect(inserts('ai_usage')[0].values).toContain('refused')
    expect(JSON.parse(String(inserts('audit_log')[0].values[5]))).toMatchObject({
      status: 'refused',
      error_code: 'ai_refused',
      tokens_in: 40,
    })
  })

  it('an answer served without a model call costs nothing and leaves no usage row', async () => {
    setLlmProviderFactoryForTests(() => fakeProvider(okResult()).provider)
    expect(await withAi(ctxOf(), { feature: 'gap_analysis' }, async () => 'from the cache')).toBe('from the cache')
    expect(inserts('ai_usage')).toEqual([])
    expect(inserts('audit_log')).toEqual([])
  })

  it('a ledger write failure does not fail the request', async () => {
    setLlmProviderFactoryForTests(() => fakeProvider(okResult({ text: 'x' })).provider)
    world.usageWriteDown = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(
      withAi(ctxOf(), { feature: 'draft' }, (ai) => ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })),
    ).resolves.toMatchObject({ ok: true })
    quiet.mockRestore()
    // The audit entry is still written.
    expect(inserts('audit_log')).toHaveLength(1)
  })
})

describe('deployed ahead of the migration: the ledger table does not exist yet', () => {
  it('AI keeps working, with today’s spend read as zero and a loud log', async () => {
    const fake = fakeProvider(okResult({ text: 'x' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    world.usageTableMissing = true
    world.orgBudget = '5000'
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await budgetState(fakeSql as never, 'org-a')).toMatchObject({ limit: 5000, used: 0, remaining: 5000 })
    await expect(
      withAi(ctxOf(), { feature: 'draft' }, (ai) => ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })),
    ).resolves.toMatchObject({ ok: true })
    expect(fake.calls).toHaveLength(1)
    // The usage row cannot be written either: logged, not thrown; the audit entry still is.
    expect(inserts('audit_log')).toHaveLength(1)
    const lines = logged.mock.calls.map((c) => String(c[0]))
    expect(lines.filter((l) => l.includes('ai_usage_table_missing')).length).toBeGreaterThanOrEqual(2)
    logged.mockRestore()
  })

  it('once the table exists the budget is enforced again', async () => {
    world.usageTableMissing = false
    world.orgBudget = '5000'
    world.usedToday = 5000
    await expect(assertWithinBudget(fakeSql as never, 'org-a')).rejects.toMatchObject({ code: 'ai_budget_exceeded' })
  })

  it('any other read failure still fails closed, a missing table of another name included', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    for (const err of [
      pgError('42P01', 'relation "org_settings" does not exist'),
      pgError('57014', 'canceling statement due to statement timeout'),
      new Error('relation "ai_usage" does not exist'),
    ]) {
      const sql = makeFakeSql(() => {
        throw err
      })
      await expect(assertWithinBudget(sql as never, 'org-a')).rejects.toMatchObject({ status: 503 })
    }
    quiet.mockRestore()
  })
})

describe('usage row for a user the region database does not hold', () => {
  it('is written without the user rather than lost, so the budget still counts', async () => {
    world.userRowMissing = true
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await recordUsage(fakeSql as never, {
      orgId: 'org-a',
      userId: 'user-1',
      feature: 'draft',
      provider: 'anthropic',
      model: 'm',
      usage: { tokensIn: 7, tokensOut: 3, cached: 0 },
      calls: 1,
      status: 'ok',
      requestId: 'req-1',
      demo: false,
    })
    const rows = inserts('ai_usage')
    expect(rows.map((r) => r.values[1])).toEqual(['user-1', null])
    expect(rows[1].values).toEqual(expect.arrayContaining(['org-a', 7, 3]))
    expect(logged.mock.calls.some((c) => String(c[0]).includes('ai_usage_user_reference_missing'))).toBe(true)
    logged.mockRestore()
  })
})

/** A provider whose call only ends when its signal aborts, as a stalled model call does. */
function stalledProvider(partial: LlmResult['usage'] = { tokensIn: 40, tokensOut: 9, cached: 0 }) {
  const signals: Array<AbortSignal | undefined> = []
  const call = (req: LlmRequest) =>
    new Promise<LlmResult>((resolve) => {
      signals.push(req.signal)
      const stop = () =>
        resolve({
          ok: false,
          code: 'aborted',
          error: 'request aborted',
          model: 'm',
          provider: 'anthropic',
          usage: partial,
        })
      if (req.signal?.aborted) stop()
      else req.signal?.addEventListener('abort', stop, { once: true })
    })
  const provider: LlmProvider = {
    ...fakeProvider(okResult()).provider,
    complete: call,
    stream: (req) => call(req),
  }
  return { provider, signals }
}

describe('request deadline', () => {
  it('leaves room under the function limit of api/ai/*.ts', async () => {
    const { readFileSync } = await import('node:fs')
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      functions: Record<string, { maxDuration: number }>
    }
    const limitMs = vercel.functions['api/ai/*.ts'].maxDuration * 1000
    expect(AI_RUN_DEADLINE_MS).toBeLessThanOrEqual(limitMs - 15_000)
  })

  it('stops a stalled call, and the run still ends with its usage row and audit entry', async () => {
    const stalled = stalledProvider()
    setLlmProviderFactoryForTests(() => stalled.provider)
    const result = await withAi(ctxOf(), { feature: 'draft', deadlineMs: 20 }, async (ai) => {
      const r = await ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })
      expect(deadlineExceeded(ai.signal)).toBe(true)
      return r
    })
    expect(result).toMatchObject({ ok: false, code: 'aborted' })
    // Partial tokens are metered; the outcome is an error (not "aborted": the caller did not leave).
    const usage = inserts('ai_usage')
    expect(usage).toHaveLength(1)
    expect(usage[0].values).toEqual(expect.arrayContaining([40, 9, 'error']))
    const details = JSON.parse(String(inserts('audit_log')[0].values[5])) as Record<string, unknown>
    expect(details).toMatchObject({ status: 'error', deadline_exceeded: true, tokens_in: 40, tokens_out: 9 })
  })

  it('bounds every call of the request, together with the caller’s own signal', async () => {
    const stalled = stalledProvider()
    setLlmProviderFactoryForTests(() => stalled.provider)
    const client = new AbortController()
    await withAi(ctxOf(), { feature: 'assistant', deadlineMs: 20 }, async (ai) => {
      await ai.provider.stream({ system: 's', maxTokens: 1, messages: [], signal: client.signal }, () => undefined)
      // After the deadline a further call ends at once.
      await ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })
    })
    expect(stalled.signals).toHaveLength(2)
    expect(stalled.signals.every((s) => s?.aborted)).toBe(true)
    expect(client.signal.aborted).toBe(false)

    // The caller leaving is a different outcome.
    fakeSql.calls.length = 0
    const leaving = new AbortController()
    await withAi(ctxOf(), { feature: 'assistant' }, async (ai) => {
      setTimeout(() => leaving.abort(), 5)
      await ai.provider.stream({ system: 's', maxTokens: 1, messages: [], signal: leaving.signal }, () => undefined)
    })
    expect(inserts('ai_usage')[0].values).toContain('aborted')
  })
})

describe('settle: the ledger before the end of a streamed response', () => {
  it('writes once, when asked, and withAi does not write again', async () => {
    setLlmProviderFactoryForTests(() => fakeProvider(okResult({ text: 'x' })).provider)
    let atSettle = { usage: 0, audit: 0 }
    await withAi(ctxOf(), { feature: 'assistant' }, async (ai) => {
      await ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })
      ai.outcome('error')
      await ai.settle()
      atSettle = { usage: inserts('ai_usage').length, audit: inserts('audit_log').length }
      await ai.settle()
    })
    expect(atSettle).toEqual({ usage: 1, audit: 1 })
    expect(inserts('ai_usage')).toHaveLength(1)
    expect(inserts('audit_log')).toHaveLength(1)
    expect(inserts('ai_usage')[0].values).toContain('error')
  })

  it('does not throw when the ledger is down', async () => {
    setLlmProviderFactoryForTests(() => fakeProvider(okResult({ text: 'x' })).provider)
    world.usageWriteDown = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(
      withAi(ctxOf(), { feature: 'assistant' }, async (ai) => {
        await ai.provider.complete({ system: 's', maxTokens: 1, messages: [] })
        await ai.settle()
        return 'sent'
      }),
    ).resolves.toBe('sent')
    quiet.mockRestore()
  })
})

describe('deployment status (GET /api/health)', () => {
  it('reports either provider, the kill switch and the demo flag', () => {
    setLlmProviderFactoryForTests(
      (id) => fakeProvider(okResult(), { id, configured: id === 'openai_compatible' }).provider,
    )
    expect(aiDeploymentStatus()).toEqual({
      enabled: true,
      anthropic: false,
      openaiCompatible: true,
      demoAssistant: false,
    })
    process.env.AI_ENABLED = 'false'
    process.env.PUBLIC_DEMO_AI = 'on'
    expect(aiDeploymentStatus()).toMatchObject({ enabled: false, demoAssistant: true })
    delete process.env.AI_ENABLED
  })
})
