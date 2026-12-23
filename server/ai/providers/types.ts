/**
 * Provider-neutral LLM request/response types (see server/ai/llm.ts).
 *
 * One request shape serves both providers:
 *   - plain text, optionally as structured JSON (`json`);
 *   - tool calling (`tools`): the model may answer with `toolCalls`; the
 *     caller runs them and sends the conversation back with an `assistant`
 *     turn (as returned in `LlmResult.assistant`) followed by one `tool`
 *     message per call;
 *   - streaming (`provider.stream`): text deltas are pushed to `onEvent`
 *     while the full result is still returned at the end.
 */

export type LlmProviderId = 'anthropic' | 'openai_compatible'

export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mediaType: 'image/png' | 'image/jpeg'; data: string }
  | { type: 'document'; mediaType: 'application/pdf'; data: string }

/** A tool call the model asked for. `input` is parsed JSON, not yet validated. */
export interface LlmToolCall {
  id: string
  name: string
  input: unknown
}

export interface LlmUserMessage {
  role: 'user'
  content: string | LlmContentPart[]
}

export interface LlmAssistantMessage {
  role: 'assistant'
  content: string
  toolCalls?: LlmToolCall[]
  /**
   * The provider's own form of this turn (Anthropic: the content blocks,
   * including thinking blocks that must be replayed unchanged). Opaque to
   * callers; pass `LlmResult.assistant` back as received.
   */
  raw?: unknown
}

export interface LlmToolMessage {
  role: 'tool'
  toolCallId: string
  name: string
  content: string
  isError?: boolean
}

export type LlmMessage = LlmUserMessage | LlmAssistantMessage | LlmToolMessage

/**
 * Structured ("JSON mode") output. Anthropic uses structured outputs
 * (`output_config.format`); OpenAI-compatible providers use
 * `response_format: { type: 'json_object' }` plus the schema in the prompt.
 */
export interface LlmJsonSpec {
  name: string
  description?: string
  schema: Record<string, unknown>
}

export interface LlmTool {
  name: string
  description: string
  /** JSON Schema of the arguments (an object schema). */
  schema: Record<string, unknown>
}

export type LlmEffort = 'low' | 'medium' | 'high'

export interface LlmRequest {
  system: string
  messages: LlmMessage[]
  /** Budget for the visible answer. Providers that reason before answering add their own headroom. */
  maxTokens: number
  json?: LlmJsonSpec
  /** Tools the model may call (never forced). Not combined with `json`. */
  tools?: LlmTool[]
  /** Mark the system prompt as a prompt-cache breakpoint (Anthropic only; no-op elsewhere). */
  cacheSystem?: boolean
  /** How much the model should deliberate (Anthropic `output_config.effort`; ignored elsewhere). Default 'medium'. */
  effort?: LlmEffort
  /** Abort the provider call (the browser closed the stream). */
  signal?: AbortSignal
}

export interface LlmUsage {
  /** Input tokens billed at the normal rate (includes cache writes). */
  tokensIn: number
  tokensOut: number
  /** Input tokens read from the provider's prompt cache. */
  cached: number
}

export type LlmErrorCode =
  | 'not_configured'
  | 'unsupported_input'
  | 'provider_error'
  | 'invalid_json'
  /** The model declined to answer (safety refusal). */
  | 'refused'
  | 'aborted'

export type LlmStopReason = 'end' | 'tool_calls' | 'max_tokens'

export interface LlmSuccess {
  ok: true
  text: string
  /** Parsed structured output when `json` was requested. */
  json?: unknown
  /** Tool calls the model asked for (only with `tools`). */
  toolCalls: LlmToolCall[]
  stopReason: LlmStopReason
  /** This turn as a message, ready to append to the conversation. */
  assistant: LlmAssistantMessage
  usage: LlmUsage
  model: string
  provider: LlmProviderId
}

export interface LlmFailure {
  ok: false
  /** Diagnostic for the server log only (aiProviderFailed); never sent to a client. */
  error: string
  code: LlmErrorCode
  /** Any free text the model produced (e.g. an explanation instead of JSON). */
  text?: string
  /**
   * Tokens the failed call still consumed. For a stream that was cut off
   * (aborted, deadline, dropped connection) this is what the provider had
   * reported so far, completed by `estimateTokens` where it had reported
   * nothing yet, so an abandoned request is never free against the budget.
   */
  usage?: LlmUsage
  model: string
  provider: LlmProviderId
}

export type LlmResult = LlmSuccess | LlmFailure

export interface LlmStreamEvent {
  type: 'text'
  delta: string
}

export interface LlmProvider {
  id: LlmProviderId
  /** Default model id used for requests. */
  model: string
  /** Human label for settings UI, e.g. "Anthropic Claude" / "Qwen (DashScope)". */
  label: string
  configured(): boolean
  /** Error string returned with HTTP 503 when not configured (contains "not configured"). */
  notConfiguredError: string
  supports: { pdf: boolean; images: boolean }
  complete(req: LlmRequest): Promise<LlmResult>
  /** As `complete`, pushing text deltas to `onEvent` as they arrive. */
  stream(req: LlmRequest, onEvent: (e: LlmStreamEvent) => void): Promise<LlmResult>
}

export const ZERO_USAGE: LlmUsage = { tokensIn: 0, tokensOut: 0, cached: 0 }

/** Tokens charged for an image or a document part when a request's size has to be estimated. */
export const ESTIMATED_TOKENS_PER_ATTACHMENT = 1_500

/**
 * Token estimate for text the provider gave no count for (a stream cut off
 * before its usage arrived): one token per two characters. That is high for
 * Latin text (about four characters per token) and close for Chinese, so the
 * daily budget errs towards counting. Only used when no real count exists.
 */
export function estimateTokens(chars: number): number {
  return Math.ceil(Math.max(0, chars) / 2)
}

/** `estimateTokens` over everything a request sends: system prompt, messages, tool definitions. */
export function estimateRequestTokens(req: Pick<LlmRequest, 'system' | 'messages' | 'tools' | 'json'>): number {
  let chars = req.system.length
  let attachments = 0
  for (const m of req.messages) {
    if (typeof m.content === 'string') chars += m.content.length
    else
      for (const part of m.content) {
        if (part.type === 'text') chars += part.text.length
        else attachments++
      }
    if (m.role === 'assistant') for (const c of m.toolCalls ?? []) chars += JSON.stringify(c.input ?? {}).length
  }
  for (const tl of req.tools ?? []) chars += tl.name.length + tl.description.length + JSON.stringify(tl.schema).length
  if (req.json) chars += JSON.stringify(req.json.schema).length
  return estimateTokens(chars) + attachments * ESTIMATED_TOKENS_PER_ATTACHMENT
}

export function addUsage(a: LlmUsage, b: LlmUsage | undefined): LlmUsage {
  if (!b) return a
  return { tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, cached: a.cached + b.cached }
}
