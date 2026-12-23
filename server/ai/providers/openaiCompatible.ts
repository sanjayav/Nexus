import { describeError } from '../../http/log.js'
import { pdfToModelInput } from '../pdfText.js'
import { DEFAULT_MAINLAND_PROVIDER_LABEL } from '../../../shared/aiProvider.js'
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
 * OpenAI-compatible Chat Completions provider for mainland-China models.
 *
 * Env (all read at call time):
 *   LLM_CN_BASE_URL       base URL up to and including the version segment, e.g.
 *                           Qwen on Alibaba Cloud Model Studio / DashScope:
 *                             https://dashscope.aliyuncs.com/compatible-mode/v1
 *                           DeepSeek:
 *                             https://api.deepseek.com/v1
 *                         `/chat/completions` is appended. Must be https.
 *   LLM_CN_API_KEY        bearer key for that endpoint
 *   LLM_CN_MODEL          e.g. qwen-plus, qwen-max, deepseek-chat
 *   LLM_CN_VISION_MODEL   optional vision model (e.g. qwen-vl-max) used when a
 *                         request carries images; without it image input is
 *                         rejected with `unsupported_input`
 *   LLM_CN_LABEL          optional display label (default "Mainland model (OpenAI-compatible)")
 *
 * Structured output uses `response_format: { type: 'json_object' }` (supported
 * by DashScope and DeepSeek) with the JSON Schema embedded in the system
 * prompt; the reply is parsed and returned as `json`.
 *
 * Tool calling uses the Chat Completions `tools` / `tool_calls` shape with
 * `tool_choice: 'auto'`. Streaming (`provider.stream`) reads the endpoint's
 * server-sent events and asks for usage in the last chunk
 * (`stream_options.include_usage`).
 *
 * PDF input: these endpoints take no PDF blocks, so a PDF is converted here
 * (server/ai/pdfText.ts): its text layer is sent as text; a scanned PDF's
 * embedded page images are sent to the vision model. A PDF with neither a
 * readable text layer nor embedded JPEG pages is `unsupported_input`.
 * Prompt caching hints and `effort` are ignored.
 *
 * A call that is cut off (the caller's signal, which carries the request
 * deadline; this provider's own timeout; a dropped stream) is still metered.
 * These endpoints report usage only in the last chunk, so until that arrives
 * the figures are estimates (types.ts estimateTokens): the request for the
 * input, the text and tool arguments received so far for the output.
 */

type FetchLike = (input: string, init: RequestInit) => Promise<Response>

export interface OpenAiCompatibleOptions {
  baseUrl?: string
  apiKey?: string
  model?: string
  visionModel?: string
  label?: string
  fetchImpl?: FetchLike
  timeoutMs?: number
}

export function openAiCompatibleOptionsFromEnv(
  env: Record<string, string | undefined> = process.env,
): OpenAiCompatibleOptions {
  return {
    baseUrl: env.LLM_CN_BASE_URL?.trim() || undefined,
    apiKey: env.LLM_CN_API_KEY?.trim() || undefined,
    model: env.LLM_CN_MODEL?.trim() || undefined,
    visionModel: env.LLM_CN_VISION_MODEL?.trim() || undefined,
    label: env.LLM_CN_LABEL?.trim() || undefined,
  }
}

function isHttpsUrl(u: string | undefined): u is string {
  if (!u) return false
  try {
    return new URL(u).protocol === 'https:'
  } catch {
    return false
  }
}

/** Strip ```json fences some models add despite json_object mode. */
export function extractJsonText(raw: string): string {
  const s = raw.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(s)?.[1]
  if (fenced !== undefined) return fenced
  const first = s.indexOf('{')
  const last = s.lastIndexOf('}')
  if (first > 0 && last > first) return s.slice(first, last + 1)
  return s
}

type OaiPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
type OaiContent = string | OaiPart[]

interface OaiToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

type OaiMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: OaiContent }
  | { role: 'assistant'; content: string | null; tool_calls?: OaiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

interface Converted {
  messages: OaiMessage[]
  hasImage: boolean
  /** A PDF that could not be turned into text or page images. */
  unreadablePdf: boolean
}

function userContent(content: string | LlmContentPart[]): {
  content: OaiContent
  hasImage: boolean
  unreadablePdf: boolean
} {
  if (typeof content === 'string') return { content, hasImage: false, unreadablePdf: false }
  const parts: OaiPart[] = []
  let unreadablePdf = false
  for (const p of content) {
    if (p.type === 'text') parts.push({ type: 'text', text: p.text })
    else if (p.type === 'image')
      parts.push({ type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.data}` } })
    else {
      const pdf = pdfToModelInput(Buffer.from(p.data, 'base64'))
      if (pdf.text) parts.push({ type: 'text', text: `PDF document text:\n\n${pdf.text}` })
      else if (pdf.images.length > 0)
        for (const img of pdf.images)
          parts.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${img.toString('base64')}` } })
      else unreadablePdf = true
    }
  }
  const hasImage = parts.some((p) => p.type === 'image_url')
  if (hasImage) return { content: parts, hasImage, unreadablePdf }
  // Text-only → plain string for the widest compatibility (DeepSeek).
  return {
    content: parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join('\n\n'),
    hasImage,
    unreadablePdf,
  }
}

function assistantMessage(m: LlmAssistantMessage): OaiMessage {
  const calls = (m.toolCalls ?? []).map((c): OaiToolCall => ({
    id: c.id,
    type: 'function',
    function: { name: c.name, arguments: typeof c.input === 'string' ? c.input : JSON.stringify(c.input ?? {}) },
  }))
  return calls.length > 0
    ? { role: 'assistant', content: m.content || null, tool_calls: calls }
    : { role: 'assistant', content: m.content }
}

function convert(system: string, messages: LlmMessage[]): Converted {
  const out: OaiMessage[] = [{ role: 'system', content: system }]
  let hasImage = false
  let unreadablePdf = false
  for (const m of messages) {
    if (m.role === 'assistant') out.push(assistantMessage(m))
    else if (m.role === 'tool') out.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content })
    else {
      const c = userContent(m.content)
      hasImage ||= c.hasImage
      unreadablePdf ||= c.unreadablePdf
      out.push({ role: 'user', content: c.content })
    }
  }
  return { messages: out, hasImage, unreadablePdf }
}

interface OaiUsage {
  prompt_tokens?: number
  completion_tokens?: number
  prompt_cache_hit_tokens?: number
  prompt_tokens_details?: { cached_tokens?: number }
}

function usageOf(u: OaiUsage | null | undefined): LlmUsage {
  const cached = u?.prompt_cache_hit_tokens ?? u?.prompt_tokens_details?.cached_tokens ?? 0
  return {
    // prompt_tokens includes the cached part; keep the two apart like the Anthropic provider.
    tokensIn: Math.max(0, (u?.prompt_tokens ?? 0) - cached),
    tokensOut: u?.completion_tokens ?? 0,
    cached,
  }
}

/** Tool arguments arrive as a JSON string; an unparseable one is kept as text so validation rejects it. */
function parseArguments(raw: string): unknown {
  if (!raw.trim()) return {}
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw
  }
}

interface Completion {
  text: string
  toolCalls: LlmToolCall[]
  finishReason: string | null
  usage: OaiUsage | null
  model: string | null
  errorMessage: string | null
  /** Characters generated so far (text and tool-call arguments). */
  chars: number
}

const emptyCompletion = (): Completion => ({
  text: '',
  toolCalls: [],
  finishReason: null,
  usage: null,
  model: null,
  errorMessage: null,
  chars: 0,
})

interface OaiChunk {
  model?: string
  choices?: Array<{
    message?: { content?: string | null; tool_calls?: OaiToolCall[] }
    delta?: {
      content?: string | null
      tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }>
    }
    finish_reason?: string | null
  }>
  usage?: OaiUsage | null
  error?: { message?: string }
}

/**
 * Read a Chat Completions event stream to the end, pushing text deltas as
 * they arrive. `out` is filled as the stream is read, so a caller that
 * passes its own object still has what arrived when the read is cut off.
 */
export async function readChatCompletionStream(
  body: ReadableStream<Uint8Array>,
  onText: (delta: string) => void,
  out: Completion = emptyCompletion(),
): Promise<Completion> {
  const calls = new Map<number, { id: string; name: string; args: string }>()
  const decoder = new TextDecoder()
  const reader = body.getReader()
  let buffer = ''
  const handle = (line: string) => {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') return
    let chunk: OaiChunk
    try {
      chunk = JSON.parse(data) as OaiChunk
    } catch {
      return
    }
    if (chunk.model) out.model = chunk.model
    if (chunk.usage) out.usage = chunk.usage
    if (chunk.error?.message) out.errorMessage = chunk.error.message
    const choice = chunk.choices?.[0]
    if (!choice) return
    if (choice.finish_reason) out.finishReason = choice.finish_reason
    const delta = choice.delta
    if (delta?.content) {
      out.text += delta.content
      out.chars += delta.content.length
      onText(delta.content)
    }
    for (const tc of delta?.tool_calls ?? []) {
      const index = tc.index ?? 0
      const cur = calls.get(index) ?? { id: '', name: '', args: '' }
      if (tc.id) cur.id = tc.id
      if (tc.function?.name) cur.name += tc.function.name
      if (tc.function?.arguments) {
        cur.args += tc.function.arguments
        out.chars += tc.function.arguments.length
      }
      calls.set(index, cur)
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      handle(buffer.slice(0, nl).trimEnd())
      buffer = buffer.slice(nl + 1)
    }
  }
  if (buffer.trim()) handle(buffer.trim())
  out.toolCalls = [...calls.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, c]) => ({ id: c.id || `call_${index}`, name: c.name, input: parseArguments(c.args) }))
  return out
}

export function createOpenAiCompatibleProvider(
  opts: OpenAiCompatibleOptions = openAiCompatibleOptionsFromEnv(),
): LlmProvider {
  const model = opts.model ?? ''
  const label = opts.label ?? DEFAULT_MAINLAND_PROVIDER_LABEL
  const missing = !isHttpsUrl(opts.baseUrl)
    ? 'LLM_CN_BASE_URL'
    : !opts.apiKey
      ? 'LLM_CN_API_KEY'
      : !model
        ? 'LLM_CN_MODEL'
        : null
  const notConfiguredError = `${missing ?? 'LLM_CN_API_KEY'} not configured`
  const doFetch: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init))

  async function run(req: LlmRequest, onEvent?: (e: LlmStreamEvent) => void): Promise<LlmResult> {
    const fail = (
      code: LlmFailure['code'],
      error: string,
      usedModel = model,
      extra: Partial<LlmFailure> = {},
    ): LlmFailure => ({ ok: false, code, error, model: usedModel, provider: 'openai_compatible', ...extra })
    if (missing) return fail('not_configured', notConfiguredError)

    let system = req.system
    if (req.json) {
      system += `\n\nOUTPUT FORMAT: Respond with ONLY one JSON object (no markdown, no prose) named "${req.json.name}"${req.json.description ? ` (${req.json.description})` : ''}. It must validate against this JSON Schema:\n${JSON.stringify(req.json.schema)}`
    }
    const converted = convert(system, req.messages)
    if (converted.unreadablePdf) {
      return fail(
        'unsupported_input',
        'The PDF has no readable text layer and no embedded page images. Upload an image (PNG/JPEG) or a spreadsheet instead.',
      )
    }
    if (converted.hasImage && !opts.visionModel) {
      return fail(
        'unsupported_input',
        'Image input needs LLM_CN_VISION_MODEL to be configured for the mainland AI provider.',
      )
    }
    const useModel = converted.hasImage ? opts.visionModel! : model
    const streaming = Boolean(onEvent)

    const body: Record<string, unknown> = {
      model: useModel,
      max_tokens: req.maxTokens,
      messages: converted.messages,
    }
    if (req.json) body.response_format = { type: 'json_object' }
    if (req.tools?.length) {
      body.tools = req.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.schema },
      }))
      body.tool_choice = 'auto'
    }
    if (streaming) {
      body.stream = true
      body.stream_options = { include_usage: true }
    }

    // Already stopped (deadline passed, caller gone): nothing is sent, nothing is used.
    if (req.signal?.aborted) return fail('aborted', 'request aborted before it was sent', useModel)

    const url = `${opts.baseUrl!.replace(/\/+$/, '')}/chat/completions`
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? (streaming ? 120_000 : 60_000))
    const onAbort = () => ctl.abort()
    req.signal?.addEventListener('abort', onAbort, { once: true })
    if (req.signal?.aborted) ctl.abort()

    let done: Completion
    // Filled while the stream is read, so a cut-off call can still be metered.
    const partial = emptyCompletion()
    let answered = false
    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify(body),
        signal: ctl.signal,
      })
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        return fail('provider_error', `${label} HTTP ${res.status}: ${errText.slice(0, 300)}`, useModel)
      }
      answered = true
      if (onEvent && res.body) {
        done = await readChatCompletionStream(res.body, (delta) => onEvent({ type: 'text', delta }), partial)
      } else {
        const json = (await res.json()) as OaiChunk
        const message = json.choices?.[0]?.message
        done = {
          text: message?.content ?? '',
          toolCalls: (message?.tool_calls ?? []).map((c, i) => ({
            id: c.id || `call_${i}`,
            name: c.function.name,
            input: parseArguments(c.function.arguments),
          })),
          finishReason: json.choices?.[0]?.finish_reason ?? null,
          usage: json.usage ?? null,
          model: json.model ?? null,
          errorMessage: json.error?.message ?? null,
          chars: 0,
        }
        if (onEvent && done.text) onEvent({ type: 'text', delta: done.text })
      }
    } catch (err: unknown) {
      // Cut off by the caller, by the timeout above, or mid-stream: the request was accepted and
      // has used tokens. A connection that never got an answer and was not cut off used none.
      const cutOff = ctl.signal.aborted
      const used: Partial<LlmFailure> =
        cutOff || answered
          ? {
              usage: partial.usage
                ? usageOf(partial.usage)
                : { tokensIn: estimateRequestTokens(req), tokensOut: estimateTokens(partial.chars), cached: 0 },
            }
          : {}
      if (req.signal?.aborted) return fail('aborted', 'request aborted', partial.model ?? useModel, used)
      return fail('provider_error', describeError(err).error, partial.model ?? useModel, used)
    } finally {
      clearTimeout(timer)
      req.signal?.removeEventListener('abort', onAbort)
    }

    const usage = usageOf(done.usage)
    const usedModel = done.model ?? useModel
    const meta = { usage, model: usedModel, provider: 'openai_compatible' as const }
    const text = done.text
    if (!text && done.toolCalls.length === 0 && done.errorMessage) {
      return fail('provider_error', done.errorMessage, usedModel, { usage })
    }
    if (done.finishReason === 'content_filter') {
      return fail('refused', `${label} declined to answer (content filter)`, usedModel, { usage, text })
    }
    const truncated = done.finishReason === 'length'
    // A reply cut off at the output limit may carry half-written arguments: never run it.
    const toolCalls = truncated ? [] : done.toolCalls
    const assistant: LlmAssistantMessage = {
      role: 'assistant',
      content: text,
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
    }
    if (req.json) {
      try {
        const parsed = JSON.parse(extractJsonText(text)) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
        return { ok: true, text, json: parsed, toolCalls: [], stopReason: 'end', assistant, ...meta }
      } catch {
        return fail('invalid_json', `${label} did not return valid JSON for ${req.json.name}`, usedModel, {
          usage,
          text,
        })
      }
    }
    return {
      ok: true,
      text,
      toolCalls,
      stopReason: truncated ? 'max_tokens' : toolCalls.length > 0 ? 'tool_calls' : 'end',
      assistant,
      ...meta,
    }
  }

  return {
    id: 'openai_compatible',
    model,
    label,
    notConfiguredError,
    // PDFs are converted to text or page images before the request (server/ai/pdfText.ts).
    supports: { pdf: true, images: Boolean(opts.visionModel) },
    configured: () => missing === null,
    complete: (req) => run(req),
    stream: (req, onEvent) => run(req, onEvent),
  }
}
