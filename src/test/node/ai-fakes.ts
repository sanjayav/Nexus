/**
 * Stand-ins for AI tests: a scripted provider (no model is ever called) and
 * result builders. The provider answers each call with the next scripted
 * reply, records the request, and replays `text` as stream deltas.
 */
import type {
  LlmFailure,
  LlmProvider,
  LlmProviderId,
  LlmRequest,
  LlmResult,
  LlmSuccess,
  LlmToolCall,
} from '../../../server/ai/providers/types'

export function okResult(
  over: Partial<Pick<LlmSuccess, 'text' | 'json' | 'toolCalls' | 'usage' | 'model' | 'provider' | 'stopReason'>> = {},
): LlmSuccess {
  const text = over.text ?? ''
  const toolCalls: LlmToolCall[] = over.toolCalls ?? []
  return {
    ok: true,
    text,
    ...(over.json !== undefined ? { json: over.json } : {}),
    toolCalls,
    stopReason: over.stopReason ?? (toolCalls.length > 0 ? 'tool_calls' : 'end'),
    assistant: { role: 'assistant', content: text, ...(toolCalls.length > 0 ? { toolCalls } : {}) },
    usage: over.usage ?? { tokensIn: 10, tokensOut: 5, cached: 0 },
    model: over.model ?? 'fake-model',
    provider: over.provider ?? 'anthropic',
  }
}

export function failResult(code: LlmFailure['code'], over: Partial<LlmFailure> = {}): LlmFailure {
  return { ok: false, code, error: `fake ${code}`, model: 'fake-model', provider: 'anthropic', ...over }
}

export type Reply = LlmResult | ((req: LlmRequest, call: number) => LlmResult)

export interface FakeProvider {
  provider: LlmProvider
  /** Every request received, in order. */
  calls: LlmRequest[]
}

/**
 * A provider that answers from `script` (the last entry repeats). `id`
 * selects which provider it claims to be.
 */
export function fakeProvider(
  script: Reply | Reply[],
  opts: { id?: LlmProviderId; configured?: boolean; pdf?: boolean } = {},
): FakeProvider {
  const replies = Array.isArray(script) ? script : [script]
  const calls: LlmRequest[] = []
  const id = opts.id ?? 'anthropic'
  const next = (req: LlmRequest): LlmResult => {
    // Snapshot the conversation: the loop appends to the same array afterwards.
    calls.push({ ...req, messages: [...req.messages] })
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)]
    const result = typeof reply === 'function' ? reply(req, calls.length - 1) : reply
    if (!result) throw new Error('fakeProvider: empty script')
    return result.ok ? { ...result, provider: id } : { ...result, provider: id }
  }
  const provider: LlmProvider = {
    id,
    model: id === 'anthropic' ? 'claude-test' : 'qwen-test',
    label: id,
    notConfiguredError: id === 'anthropic' ? 'ANTHROPIC_API_KEY not configured' : 'LLM_CN_API_KEY not configured',
    supports: { pdf: opts.pdf ?? true, images: true },
    configured: () => opts.configured ?? true,
    complete: async (req) => next(req),
    stream: async (req, onEvent) => {
      const result = next(req)
      if (result.ok && result.text) {
        // Two deltas, so tests see real streaming order.
        const mid = Math.ceil(result.text.length / 2)
        onEvent({ type: 'text', delta: result.text.slice(0, mid) })
        if (mid < result.text.length) onEvent({ type: 'text', delta: result.text.slice(mid) })
      }
      return result
    },
  }
  return { provider, calls }
}

/** The text of one message of a recorded request ('' when it is not plain text). */
export function messageText(req: LlmRequest | undefined, index = 0): string {
  const content = req?.messages[index]?.content
  return typeof content === 'string' ? content : ''
}

/** A Chat Completions request body, as far as the tests read it. */
export interface SentBody {
  model?: string
  stream?: boolean
  stream_options?: unknown
  tools?: unknown
  tool_choice?: unknown
  messages: Array<{ role: string; content: unknown }>
}

/** The JSON body a stubbed `fetch` was called with. */
export function sentBody(call: readonly [string, RequestInit] | undefined): SentBody {
  return JSON.parse(typeof call?.[1].body === 'string' ? call[1].body : '{"messages":[]}') as SentBody
}
