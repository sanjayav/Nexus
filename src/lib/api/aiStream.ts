/**
 * The assistant's transport (protocol: shared/contracts/ai.ts, version 1).
 *
 * `askAssistant()` posts one turn and reports what the server sends as it
 * arrives. It asks for an event stream first; when the stream does not open
 * (a proxy buffers or strips it, the network drops before the first byte, the
 * browser cannot read a streamed body) it asks again for one JSON body and
 * replays that as `start` + `done`, so callers handle one shape.
 *
 * A refusal decided before the first byte (AI off, demo, expired trial, rate
 * limit, budget, not configured) is an ApiError from either form and is never
 * retried here. Aborting the signal stops reading and closes the connection,
 * which stops the run on the server.
 */
import {
  aiAssistantResponseSchema,
  aiStreamEventSchemas,
  type AiAssistantMessage,
  type AiAssistantResult,
  type AiLabelFields,
  type AiPageContext,
  type AiStreamEvent,
  type AiStreamEventName,
} from '../../../shared/contracts/ai'
import i18next from 'i18next'
import { ApiError, request, requestStream } from '../http/client'

export type { AiStreamEvent } from '../../../shared/contracts/ai'

const JSON_TIMEOUT_MS = 120_000

/** Incremental `text/event-stream` parser: feed it chunks, get `(event, data)` pairs. Comment lines are skipped. */
export function createSseParser(onEvent: (event: string, data: string) => void) {
  let buffer = ''
  let event = 'message'
  let data: string[] = []
  const dispatch = () => {
    if (data.length > 0) onEvent(event, data.join('\n'))
    event = 'message'
    data = []
  }
  const line = (raw: string) => {
    if (raw === '') {
      dispatch()
      return
    }
    if (raw.startsWith(':')) return
    const colon = raw.indexOf(':')
    const field = colon === -1 ? raw : raw.slice(0, colon)
    let value = colon === -1 ? '' : raw.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }
  return {
    feed(chunk: string) {
      buffer += chunk
      let at: number
      while ((at = buffer.search(/\r\n|\n|\r/)) !== -1) {
        // A lone "\r" at the very end may be the first half of "\r\n": wait for more.
        if (buffer[at] === '\r' && at === buffer.length - 1) break
        const width = buffer.startsWith('\r\n', at) ? 2 : 1
        line(buffer.slice(0, at))
        buffer = buffer.slice(at + width)
      }
    },
    /** End of input: a last event without its closing blank line still counts. */
    flush() {
      if (buffer) line(buffer.replace(/\r$/, ''))
      buffer = ''
      dispatch()
    },
  }
}

const isEventName = (name: string): name is AiStreamEventName =>
  Object.prototype.hasOwnProperty.call(aiStreamEventSchemas, name)

/** One wire event → a typed event, or null when it is unknown or malformed (ignored, per the protocol). */
export function parseStreamEvent(name: string, data: string): AiStreamEvent | null {
  if (!isEventName(name)) return null
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return null
  }
  const parsed = aiStreamEventSchemas[name].safeParse(json)
  return parsed.success ? ({ event: name, data: parsed.data } as AiStreamEvent) : null
}

export interface AskAssistantInput {
  messages: AiAssistantMessage[]
  context?: AiPageContext
}

export interface AskAssistantOptions {
  signal: AbortSignal
  onEvent: (event: AiStreamEvent) => void
}

export interface AskAssistantOutcome {
  result: AiAssistantResult
  label: AiLabelFields | null
  /** How the answer arrived. */
  transport: 'stream' | 'json'
}

const aborted = () => new DOMException('Aborted', 'AbortError')

const interrupted = () =>
  new ApiError({ status: 0, code: 'stream_interrupted', message: i18next.t('assistant.error.interrupted') })

/** True when the failure means "the stream could not be opened", as opposed to the server refusing the request. */
function streamDidNotOpen(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true
  return err.status === 0 || err.status === 502 || err.status === 504
}

async function askJson(input: AskAssistantInput, opts: AskAssistantOptions): Promise<AskAssistantOutcome> {
  const body = await request<unknown>('/ai/assistant', {
    method: 'POST',
    json: { ...input, stream: false },
    headers: { Accept: 'application/json' },
    signal: opts.signal,
    timeoutMs: JSON_TIMEOUT_MS,
  })
  return replayJson(body, opts)
}

function replayJson(body: unknown, opts: AskAssistantOptions): AskAssistantOutcome {
  const parsed = aiAssistantResponseSchema.safeParse(body)
  if (!parsed.success) {
    throw new ApiError({ status: 200, code: 'invalid_response', message: i18next.t('http.error.invalidResponse') })
  }
  const { ai_generated, ai_label, ai_provider, ai_model, locale, ...result } = parsed.data
  const label: AiLabelFields = { ai_generated, ai_label, ai_provider, ai_model, locale }
  opts.onEvent({ event: 'start', data: { v: 1, requestId: '', ...label } })
  opts.onEvent({ event: 'done', data: result })
  return { result, label, transport: 'json' }
}

/** Ask one turn. Resolves with the complete answer; rejects with ApiError, or AbortError when stopped. */
export async function askAssistant(input: AskAssistantInput, opts: AskAssistantOptions): Promise<AskAssistantOutcome> {
  let res: Response
  try {
    res = await requestStream('/ai/assistant', {
      method: 'POST',
      json: input,
      headers: { Accept: 'text/event-stream' },
      signal: opts.signal,
    })
  } catch (err) {
    if (opts.signal.aborted) throw aborted()
    if (streamDidNotOpen(err)) return askJson(input, opts)
    throw err
  }

  const type = res.headers.get('Content-Type') ?? ''
  if (type.includes('application/json')) {
    // Something on the way answered with the JSON form already.
    const body: unknown = await res.json().catch(() => null)
    return replayJson(body, opts)
  }
  if (!res.body || !type.includes('text/event-stream')) return askJson(input, opts)

  const reader = res.body.getReader()
  const stop = () => void reader.cancel().catch(() => undefined)
  opts.signal.addEventListener('abort', stop, { once: true })
  const decoder = new TextDecoder()
  // Filled in by the parser callback.
  const got: { label: AiLabelFields | null; result: AiAssistantResult | null } = { label: null, result: null }
  let received = 0
  const parser = createSseParser((name, data) => {
    const event = parseStreamEvent(name, data)
    if (!event) return
    received++
    if (event.event === 'start') {
      const { ai_generated, ai_label, ai_provider, ai_model, locale } = event.data
      got.label = { ai_generated, ai_label, ai_provider, ai_model, locale }
    }
    if (event.event === 'done') got.result = event.data
    opts.onEvent(event)
  })
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parser.feed(decoder.decode(value, { stream: true }))
    }
    parser.feed(decoder.decode())
    parser.flush()
  } catch {
    if (opts.signal.aborted) throw aborted()
    if (received === 0) return await askJson(input, opts)
    throw interrupted()
  } finally {
    opts.signal.removeEventListener('abort', stop)
  }
  if (opts.signal.aborted) throw aborted()
  if (got.result) return { result: got.result, label: got.label, transport: 'stream' }
  // The body ended without a single event: the stream was swallowed on the way.
  if (received === 0) return askJson(input, opts)
  throw interrupted()
}
