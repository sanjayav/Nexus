import Anthropic from '@anthropic-ai/sdk'
import { describeError } from '../../http/log.js'
import {
  estimateRequestTokens,
  estimateTokens,
  type LlmAssistantMessage,
  LlmContentPart,
  LlmFailure,
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmStreamEvent,
  type LlmToolCall,
  type LlmUsage,
} from './types.js'

/**
 * The single place the Claude model id lives. Override per deployment with
 * ANTHROPIC_MODEL (a Claude 4.6-generation model or later: the provider sends
 * `output_config.effort` and structured outputs, and never sends
 * `temperature` or a forced `tool_choice`, which current models reject).
 */
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5'

export function anthropicModel(env: Record<string, string | undefined> = process.env): string {
  return env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL
}

/**
 * Current Claude models reason before they answer and that reasoning counts
 * against `max_tokens`, so a caller's small answer budget (600 tokens for a
 * one-paragraph narration) would cut the reply off mid-thought. Every request
 * gets at least this much room; answer length is steered by the prompt.
 */
export const ANTHROPIC_MIN_MAX_TOKENS = 16_000

/** What the provider uses of an SDK message stream — lets tests inject a stub. */
export interface AnthropicStreamLike {
  on(event: 'text', listener: (delta: string) => void): unknown
  finalMessage(): Promise<Anthropic.Messages.Message>
  /** The message assembled so far (SDK `MessageStream.currentMessage`); kept when the stream is cut off. */
  readonly currentMessage?: Anthropic.Messages.Message
}

/** Minimal surface of the SDK client we use. */
export interface AnthropicLike {
  messages: {
    stream(params: Anthropic.Messages.MessageStreamParams, options?: { signal?: AbortSignal }): AnthropicStreamLike
  }
}

function toAnthropicContent(content: string | LlmContentPart[]): string | Anthropic.Messages.ContentBlockParam[] {
  if (typeof content === 'string') return content
  return content.map((p): Anthropic.Messages.ContentBlockParam => {
    if (p.type === 'text') return { type: 'text', text: p.text }
    if (p.type === 'image') {
      return { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } }
    }
    return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data } }
  })
}

function assistantContent(m: LlmAssistantMessage): Anthropic.Messages.MessageParam['content'] {
  // A turn this provider produced is replayed exactly (thinking blocks included).
  if (Array.isArray(m.raw)) return m.raw as Anthropic.Messages.ContentBlockParam[]
  const blocks: Anthropic.Messages.ContentBlockParam[] = []
  if (m.content) blocks.push({ type: 'text', text: m.content })
  for (const c of m.toolCalls ?? []) blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input })
  return blocks.length > 0 ? blocks : m.content
}

/** Neutral conversation → Messages API turns. Results of one assistant turn's tool calls share ONE user message. */
export function toAnthropicMessages(messages: LlmMessage[]): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = []
  let results: Anthropic.Messages.ToolResultBlockParam[] | null = null
  for (const m of messages) {
    if (m.role === 'tool') {
      if (!results) {
        results = []
        out.push({ role: 'user', content: results })
      }
      results.push({
        type: 'tool_result',
        tool_use_id: m.toolCallId,
        content: m.content,
        ...(m.isError ? { is_error: true } : {}),
      })
      continue
    }
    results = null
    if (m.role === 'user') out.push({ role: 'user', content: toAnthropicContent(m.content) })
    else out.push({ role: 'assistant', content: assistantContent(m) })
  }
  return out
}

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
])

/**
 * A JSON Schema in the form structured outputs accept: every object closed
 * (`additionalProperties: false`), numeric / length constraints dropped (the
 * callers validate the parsed value themselves).
 */
export function toStructuredOutputSchema(schema: unknown): Record<string, unknown> {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (!node || typeof node !== 'object') return node
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (UNSUPPORTED_SCHEMA_KEYS.has(k)) continue
      if (k === 'properties' && v && typeof v === 'object') {
        out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([p, s]) => [p, walk(s)]))
      } else out[k] = walk(v)
    }
    if (out.type === 'object') out.additionalProperties = false
    return out
  }
  return walk(schema) as Record<string, unknown>
}

function usageOf(u: Anthropic.Messages.Usage | undefined): LlmUsage {
  return {
    tokensIn: (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0),
    tokensOut: u?.output_tokens ?? 0,
    cached: u?.cache_read_input_tokens ?? 0,
  }
}

/** Characters of everything generated so far in a partial message. */
function generatedChars(content: Anthropic.Messages.ContentBlock[] | undefined): number {
  let chars = 0
  for (const b of content ?? []) {
    if (b.type === 'text') chars += b.text.length
    else if (b.type === 'thinking') chars += b.thinking.length
    else if (b.type === 'tool_use' && b.input !== undefined) chars += JSON.stringify(b.input).length
  }
  return chars
}

/**
 * What a stream that did not finish has already used. `message_start`
 * carries the input (and cache) tokens; the output count only arrives with
 * `message_delta` at the end of the message, so until then it is estimated
 * from the text generated so far (types.ts estimateTokens). `sent` covers a
 * request cut off before `message_start`: the input was submitted, so it is
 * estimated too. Null when nothing can have been consumed.
 */
export function partialUsage(
  stream: AnthropicStreamLike | undefined,
  req: LlmRequest,
  sent: boolean,
): { usage: LlmUsage; model?: string } | null {
  const partial = stream?.currentMessage
  if (partial) {
    const usage = usageOf(partial.usage)
    if (partial.stop_reason == null) {
      usage.tokensOut = Math.max(usage.tokensOut, estimateTokens(generatedChars(partial.content)))
    }
    return { usage, model: partial.model }
  }
  return sent ? { usage: { tokensIn: estimateRequestTokens(req), tokensOut: 0, cached: 0 } } : null
}

export function createAnthropicProvider(
  opts: {
    apiKey?: string
    model?: string
    client?: AnthropicLike
  } = {},
): LlmProvider {
  const apiKey = opts.apiKey ?? process.env.ANTHROPIC_API_KEY
  const model = opts.model ?? anthropicModel()
  let client: AnthropicLike | null = opts.client ?? null

  const fail = (code: LlmFailure['code'], error: string, extra: Partial<LlmFailure> = {}): LlmFailure => ({
    ok: false,
    code,
    error,
    model,
    provider: 'anthropic',
    ...extra,
  })

  async function run(req: LlmRequest, onEvent?: (e: LlmStreamEvent) => void): Promise<LlmResult> {
    if (!client) {
      if (!apiKey) return fail('not_configured', 'ANTHROPIC_API_KEY not configured')
      client = new Anthropic({ apiKey })
    }
    // Already stopped (deadline passed, caller gone): nothing is sent, nothing is used.
    if (req.signal?.aborted) return fail('aborted', 'request aborted before it was sent')
    const params: Anthropic.Messages.MessageStreamParams = {
      model,
      max_tokens: Math.max(req.maxTokens, ANTHROPIC_MIN_MAX_TOKENS),
      system: req.cacheSystem ? [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }] : req.system,
      messages: toAnthropicMessages(req.messages),
      output_config: {
        effort: req.effort ?? 'medium',
        ...(req.json ? { format: { type: 'json_schema', schema: toStructuredOutputSchema(req.json.schema) } } : {}),
      },
    }
    if (req.tools?.length) {
      // Tool choice stays automatic (current models reject a forced choice); the
      // system prompt says when to call. Inputs stream as generated and are
      // validated by the caller before anything runs.
      params.tools = req.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.schema as Anthropic.Messages.Tool.InputSchema,
        eager_input_streaming: true,
      }))
    }

    let res: Anthropic.Messages.Message
    let stream: AnthropicStreamLike | undefined
    try {
      // Always streamed: a long answer never runs into an HTTP timeout, and
      // the SDK assembles the final message.
      stream = client.messages.stream(params, req.signal ? { signal: req.signal } : undefined)
      if (onEvent) stream.on('text', (delta) => onEvent({ type: 'text', delta }))
      res = await stream.finalMessage()
    } catch (err: unknown) {
      const aborted = err instanceof Anthropic.APIUserAbortError
      // A stream that was cut off has still used tokens: meter them (see partialUsage).
      const used = partialUsage(stream, req, aborted) ?? {}
      if (aborted) return fail('aborted', 'request aborted', used)
      if (err instanceof Anthropic.AuthenticationError)
        return fail('provider_error', 'Anthropic rejected the API key (401)')
      if (err instanceof Anthropic.RateLimitError) return fail('provider_error', 'Anthropic rate limit reached (429)')
      if (err instanceof Anthropic.APIError)
        return fail('provider_error', `Anthropic API error ${String(err.status ?? 'connection')}: ${err.message}`, used)
      // Not an API error: a dropped connection or a tool input that could not be parsed.
      return fail('provider_error', describeError(err).error, used)
    }

    const usage = usageOf(res.usage)
    const usedModel = res.model ?? model
    const text = res.content
      .filter((b): b is Anthropic.Messages.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
    const meta = { usage, model: usedModel, provider: 'anthropic' as const }

    if (res.stop_reason === 'refusal') {
      return fail('refused', `model declined (${res.stop_details?.category ?? 'uncategorised'})`, { text, ...meta })
    }

    const truncated = res.stop_reason === 'max_tokens'
    // A turn cut off at the output limit may carry a half-written tool input: never run it.
    const toolCalls: LlmToolCall[] = truncated
      ? []
      : res.content
          .filter((b): b is Anthropic.Messages.ToolUseBlock => b.type === 'tool_use')
          .map((b) => ({ id: b.id, name: b.name, input: b.input }))
    const assistant: LlmAssistantMessage = {
      role: 'assistant',
      content: text,
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
      raw: truncated ? undefined : res.content,
    }
    const stopReason = truncated ? 'max_tokens' : toolCalls.length > 0 ? 'tool_calls' : 'end'

    if (req.json) {
      if (truncated)
        return fail('invalid_json', `structured output for ${req.json.name} was cut off`, { text, ...meta })
      try {
        const parsed = JSON.parse(text) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
        return { ok: true, text, json: parsed, toolCalls: [], stopReason: 'end', assistant, ...meta }
      } catch {
        return fail('invalid_json', `Claude did not return valid JSON for ${req.json.name}`, { text, ...meta })
      }
    }
    return { ok: true, text, toolCalls, stopReason, assistant, ...meta }
  }

  return {
    id: 'anthropic',
    model,
    label: 'Anthropic Claude',
    notConfiguredError: 'ANTHROPIC_API_KEY not configured',
    supports: { pdf: true, images: true },
    configured: () => Boolean(opts.client || apiKey),
    complete: (req) => run(req),
    stream: (req, onEvent) => run(req, onEvent),
  }
}
