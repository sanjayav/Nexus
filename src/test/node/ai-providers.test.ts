/**
 * Streaming and tool calling on both providers (server/ai/providers/*), and
 * the PDF conversion the mainland provider relies on (server/ai/pdfText.ts).
 * Transports are stubbed: the Anthropic SDK stream and `fetch`.
 */
import { describe, it, expect, vi } from 'vitest'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import React from 'react'
import Anthropic from '@anthropic-ai/sdk'
import {
  createAnthropicProvider,
  type AnthropicStreamLike,
  toAnthropicMessages,
  toStructuredOutputSchema,
  type AnthropicLike,
} from '../../../server/ai/providers/anthropic'
import { createOpenAiCompatibleProvider, readChatCompletionStream } from '../../../server/ai/providers/openaiCompatible'
import { PDF_INFLATE_LIMITS, pdfToModelInput, parseToUnicode } from '../../../server/ai/pdfText'
import {
  ESTIMATED_TOKENS_PER_ATTACHMENT,
  estimateRequestTokens,
  estimateTokens,
  type LlmMessage,
  type LlmRequest,
  type LlmTool,
} from '../../../server/ai/providers/types'
import { sentBody } from './ai-fakes'

const TOOL: LlmTool = {
  name: 'list_reports',
  description: 'Reports',
  schema: { type: 'object', properties: {}, additionalProperties: false },
}

function anthropic(message: Record<string, unknown> | (() => never), deltas: string[] = []) {
  const stream = vi.fn((_params: Record<string, unknown>, _options?: { signal?: AbortSignal }) => ({
    on(_event: 'text', listener: (delta: string) => void) {
      for (const d of deltas) listener(d)
      return this
    },
    finalMessage: async () => {
      if (typeof message === 'function') return message()
      return { model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_details: null, usage: {}, ...message }
    },
  }))
  return { provider: createAnthropicProvider({ client: { messages: { stream } } as unknown as AnthropicLike }), stream }
}

describe('Anthropic provider: streaming and tools', () => {
  it('streams text deltas and returns the assembled answer', async () => {
    const { provider } = anthropic({ content: [{ type: 'text', text: 'Hello world' }] }, ['Hello ', 'world'])
    const seen: string[] = []
    const r = await provider.stream({ system: 's', maxTokens: 100, messages: [{ role: 'user', content: 'hi' }] }, (e) =>
      seen.push(e.delta),
    )
    expect(seen).toEqual(['Hello ', 'world'])
    expect(r).toMatchObject({ ok: true, text: 'Hello world', stopReason: 'end', toolCalls: [] })
  })

  it('offers tools without forcing one, returns the calls, and keeps the turn for replay', async () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: 'Let me look.' },
      { type: 'tool_use', id: 'toolu_1', name: 'list_reports', input: {} },
    ]
    const { provider, stream } = anthropic({ content, stop_reason: 'tool_use' })
    const r = await provider.complete({
      system: 's',
      maxTokens: 100,
      tools: [TOOL],
      messages: [{ role: 'user', content: 'q' }],
    })
    const params = stream.mock.calls[0][0]
    expect(params.tools).toEqual([
      { name: 'list_reports', description: 'Reports', input_schema: TOOL.schema, eager_input_streaming: true },
    ])
    expect(params).not.toHaveProperty('tool_choice')
    expect(params).not.toHaveProperty('temperature')
    expect(r).toMatchObject({
      ok: true,
      stopReason: 'tool_calls',
      toolCalls: [{ id: 'toolu_1', name: 'list_reports', input: {} }],
    })
    // The provider's own blocks (thinking included) come back for the next request, unchanged.
    expect(r.ok && r.assistant.raw).toBe(content)
  })

  it('sends one user message with every tool result of a turn, and replays the raw assistant turn', () => {
    const raw = [
      { type: 'thinking', thinking: '', signature: 's' },
      { type: 'tool_use', id: 'a', name: 'x', input: {} },
    ]
    const messages: LlmMessage[] = [
      { role: 'user', content: 'q' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'a', name: 'x', input: {} }], raw },
      { role: 'tool', toolCallId: 'a', name: 'x', content: '{"ok":1}' },
      { role: 'tool', toolCallId: 'b', name: 'y', content: 'failed', isError: true },
      { role: 'assistant', content: 'earlier answer' },
      { role: 'user', content: 'next' },
    ]
    expect(toAnthropicMessages(messages)).toEqual([
      { role: 'user', content: 'q' },
      { role: 'assistant', content: raw },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'a', content: '{"ok":1}' },
          { type: 'tool_result', tool_use_id: 'b', content: 'failed', is_error: true },
        ],
      },
      { role: 'assistant', content: [{ type: 'text', text: 'earlier answer' }] },
      { role: 'user', content: 'next' },
    ])
  })

  it('a refusal is not an answer; a turn cut at the output limit never runs its tools', async () => {
    const refused = anthropic({
      content: [{ type: 'text', text: '' }],
      stop_reason: 'refusal',
      stop_details: { type: 'refusal', category: 'cyber', explanation: 'x' },
    })
    expect(
      await refused.provider.complete({ system: 's', maxTokens: 1, messages: [{ role: 'user', content: 'q' }] }),
    ).toMatchObject({ ok: false, code: 'refused' })

    const cut = anthropic({
      content: [
        { type: 'text', text: 'partial' },
        { type: 'tool_use', id: 't', name: 'list_reports', input: { half: true } },
      ],
      stop_reason: 'max_tokens',
    })
    expect(
      await cut.provider.complete({
        system: 's',
        maxTokens: 1,
        tools: [TOOL],
        messages: [{ role: 'user', content: 'q' }],
      }),
    ).toMatchObject({ ok: true, stopReason: 'max_tokens', toolCalls: [], text: 'partial' })
  })

  it('maps SDK errors: an aborted request, a rate limit, anything else', async () => {
    const run = (err: unknown) =>
      anthropic(() => {
        throw err
      }).provider.complete({ system: 's', maxTokens: 1, messages: [{ role: 'user', content: 'q' }] })
    expect(await run(new Anthropic.APIUserAbortError())).toMatchObject({ ok: false, code: 'aborted' })
    const limited = await run(new Anthropic.RateLimitError(429, undefined, 'slow down', new Headers()))
    expect(limited).toMatchObject({ ok: false, code: 'provider_error' })
    expect(await run(new Error('socket hang up'))).toMatchObject({ ok: false, code: 'provider_error' })
  })

  describe('a stream that is cut off is still metered', () => {
    const req: LlmRequest = {
      system: 'You answer from the data.',
      maxTokens: 100,
      messages: [{ role: 'user', content: 'How much did we emit last year, by site?' }],
    }
    /** A stream that ends with `err`, holding `partial` as the message assembled so far. */
    const cut = (err: unknown, partial?: Record<string, unknown>) => {
      const stream = vi.fn((): AnthropicStreamLike => ({
        on() {
          return this
        },
        finalMessage: async () => {
          throw err
        },
        currentMessage: partial as AnthropicStreamLike['currentMessage'],
      }))
      const provider = createAnthropicProvider({ client: { messages: { stream } } as unknown as AnthropicLike })
      return { provider, stream }
    }
    const aborted = () => new Anthropic.APIUserAbortError()

    it('input and cache tokens come from message_start; output is estimated until message_delta arrives', async () => {
      const r = await cut(aborted(), {
        model: 'claude-opus-5-5',
        stop_reason: null,
        usage: { input_tokens: 1200, cache_creation_input_tokens: 50, cache_read_input_tokens: 300, output_tokens: 1 },
        content: [
          { type: 'thinking', thinking: 'x'.repeat(100), signature: '' },
          { type: 'text', text: 'y'.repeat(300) },
        ],
      }).provider.stream(req, () => undefined)
      expect(r).toMatchObject({
        ok: false,
        code: 'aborted',
        model: 'claude-opus-5-5',
        usage: { tokensIn: 1250, cached: 300, tokensOut: estimateTokens(400) },
      })
    })

    it('uses the reported output count once message_delta has arrived', async () => {
      const r = await cut(aborted(), {
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        usage: { input_tokens: 900, output_tokens: 57 },
        content: [{ type: 'text', text: 'y'.repeat(300) }],
      }).provider.stream(req, () => undefined)
      expect(r).toMatchObject({ code: 'aborted', usage: { tokensIn: 900, tokensOut: 57, cached: 0 } })
    })

    it('estimates the input when the abort comes before message_start', async () => {
      const r = await cut(aborted()).provider.stream(req, () => undefined)
      expect(r).toMatchObject({
        code: 'aborted',
        usage: { tokensIn: estimateRequestTokens(req), tokensOut: 0, cached: 0 },
      })
      expect(estimateRequestTokens(req)).toBeGreaterThan(20)
    })

    it('a connection dropped mid-stream keeps what was reported; a rejected request used nothing', async () => {
      const dropped = await cut(new Error('socket hang up'), {
        model: 'claude-opus-5-5',
        stop_reason: null,
        usage: { input_tokens: 700, output_tokens: 1 },
        content: [],
      }).provider.complete(req)
      expect(dropped).toMatchObject({ code: 'provider_error', usage: { tokensIn: 700, tokensOut: 1 } })
      const rejected = await cut(
        new Anthropic.AuthenticationError(401, undefined, 'bad key', new Headers()),
      ).provider.complete(req)
      expect(rejected).toMatchObject({ code: 'provider_error' })
      expect(rejected.usage).toBeUndefined()
    })

    it('a request whose signal is already aborted is never sent', async () => {
      const gone = new AbortController()
      gone.abort()
      const { provider, stream } = cut(aborted())
      const r = await provider.complete({ ...req, signal: gone.signal })
      expect(r).toMatchObject({ ok: false, code: 'aborted' })
      expect(r.usage).toBeUndefined()
      expect(stream).not.toHaveBeenCalled()
    })

    it('the estimate counts text at one token per two characters, and attachments at a flat rate', () => {
      expect(estimateTokens(0)).toBe(0)
      expect(estimateTokens(7)).toBe(4)
      expect(
        estimateRequestTokens({
          system: 'abcd',
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: 'abcdef' },
                { type: 'document', mediaType: 'application/pdf', data: 'AAAA'.repeat(10_000) },
              ],
            },
          ],
        }),
      ).toBe(5 + ESTIMATED_TOKENS_PER_ATTACHMENT)
    })
  })

  it('closes object schemas and drops constraints structured outputs reject', () => {
    expect(
      toStructuredOutputSchema({
        type: 'object',
        properties: {
          n: { type: 'number', minimum: 0, maximum: 1 },
          items: {
            type: 'array',
            maxItems: 3,
            items: { type: 'object', properties: { s: { type: 'string', maxLength: 5 } } },
          },
        },
        required: ['n'],
      }),
    ).toEqual({
      type: 'object',
      additionalProperties: false,
      properties: {
        n: { type: 'number' },
        items: {
          type: 'array',
          items: { type: 'object', additionalProperties: false, properties: { s: { type: 'string' } } },
        },
      },
      required: ['n'],
    })
  })
})

const sse = (chunks: unknown[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder()
        // Split mid-line on purpose: the reader must reassemble lines across chunks.
        const text = chunks.map((c) => `data: ${typeof c === 'string' ? c : JSON.stringify(c)}\n\n`).join('')
        const cut = Math.floor(text.length / 3)
        controller.enqueue(enc.encode(text.slice(0, cut)))
        controller.enqueue(enc.encode(text.slice(cut)))
        controller.close()
      },
    }),
    { status: 200 },
  )

describe('OpenAI-compatible provider: streaming and tools', () => {
  const base = { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', apiKey: 'k', model: 'qwen-plus' }

  it('streams text and reads usage from the last chunk', async () => {
    const fetchImpl = vi.fn(async (_u: string, _i: RequestInit) =>
      sse([
        { model: 'qwen-plus', choices: [{ delta: { content: '范围1 ' } }] },
        { choices: [{ delta: { content: '排放' }, finish_reason: 'stop' }] },
        {
          choices: [],
          usage: { prompt_tokens: 20, completion_tokens: 4, prompt_tokens_details: { cached_tokens: 5 } },
        },
        '[DONE]',
      ]),
    )
    const p = createOpenAiCompatibleProvider({ ...base, fetchImpl })
    const seen: string[] = []
    const r = await p.stream({ system: 's', maxTokens: 50, messages: [{ role: 'user', content: 'q' }] }, (e) =>
      seen.push(e.delta),
    )
    expect(seen).toEqual(['范围1 ', '排放'])
    expect(r).toMatchObject({
      ok: true,
      text: '范围1 排放',
      stopReason: 'end',
      usage: { tokensIn: 15, tokensOut: 4, cached: 5 },
    })
    const body = sentBody(fetchImpl.mock.calls[0])
    expect(body.stream).toBe(true)
    expect(body.stream_options).toEqual({ include_usage: true })
  })

  it('assembles streamed tool calls and sends tools in the Chat Completions shape', async () => {
    const fetchImpl = vi.fn(async (_u: string, _i: RequestInit) =>
      sse([
        {
          choices: [
            { delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'list_reports', arguments: '' } }] } },
          ],
        },
        {
          choices: [
            { delta: { tool_calls: [{ index: 1, id: 'call_2', function: { name: 'x', arguments: '{"a":' } }] } },
          ],
        },
        { choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: '1}' } }] } }] },
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
        '[DONE]',
      ]),
    )
    const p = createOpenAiCompatibleProvider({ ...base, fetchImpl })
    const r = await p.stream(
      { system: 's', maxTokens: 50, tools: [TOOL], messages: [{ role: 'user', content: 'q' }] },
      () => undefined,
    )
    expect(r).toMatchObject({
      ok: true,
      stopReason: 'tool_calls',
      toolCalls: [
        { id: 'call_1', name: 'list_reports', input: {} },
        { id: 'call_2', name: 'x', input: { a: 1 } },
      ],
    })
    const body = sentBody(fetchImpl.mock.calls[0])
    expect(body.tools).toEqual([
      { type: 'function', function: { name: 'list_reports', description: 'Reports', parameters: TOOL.schema } },
    ])
    expect(body.tool_choice).toBe('auto')
  })

  it('sends the tool conversation back as assistant tool_calls and tool messages', async () => {
    const fetchImpl = vi.fn(
      async (_u: string, _i: RequestInit) =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'done' }, finish_reason: 'stop' }] }), {
          status: 200,
        }),
    )
    const p = createOpenAiCompatibleProvider({ ...base, fetchImpl })
    await p.complete({
      system: 'SYS',
      maxTokens: 10,
      tools: [TOOL],
      messages: [
        { role: 'user', content: 'q' },
        { role: 'assistant', content: '', toolCalls: [{ id: 'call_1', name: 'list_reports', input: { a: 1 } }] },
        { role: 'tool', toolCallId: 'call_1', name: 'list_reports', content: '{"status":"ok"}' },
      ],
    })
    const body = sentBody(fetchImpl.mock.calls[0])
    expect(body.messages).toEqual([
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'q' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'list_reports', arguments: '{"a":1}' } }],
      },
      { role: 'tool', tool_call_id: 'call_1', content: '{"status":"ok"}' },
    ])
    expect(body).not.toHaveProperty('stream')
  })

  it('keeps unparseable tool arguments as text, drops tools of a cut-off reply, reports a content filter', async () => {
    const reply = (choice: unknown) =>
      createOpenAiCompatibleProvider({
        ...base,
        fetchImpl: async () => new Response(JSON.stringify({ choices: [choice] }), { status: 200 }),
      }).complete({ system: 's', maxTokens: 1, tools: [TOOL], messages: [{ role: 'user', content: 'q' }] })
    const call = { id: 'c', type: 'function', function: { name: 'list_reports', arguments: '{"a":' } }
    expect(await reply({ message: { content: null, tool_calls: [call] }, finish_reason: 'tool_calls' })).toMatchObject({
      ok: true,
      toolCalls: [{ id: 'c', input: '{"a":' }],
    })
    expect(await reply({ message: { content: 'part', tool_calls: [call] }, finish_reason: 'length' })).toMatchObject({
      ok: true,
      stopReason: 'max_tokens',
      toolCalls: [],
    })
    expect(await reply({ message: { content: '' }, finish_reason: 'content_filter' })).toMatchObject({
      ok: false,
      code: 'refused',
    })
  })

  it('stops when the caller aborts', async () => {
    const ctl = new AbortController()
    const fetchImpl = (_u: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        ctl.abort()
      })
    const p = createOpenAiCompatibleProvider({ ...base, fetchImpl })
    expect(
      await p.stream(
        { system: 's', maxTokens: 1, signal: ctl.signal, messages: [{ role: 'user', content: 'q' }] },
        () => undefined,
      ),
    ).toMatchObject({ ok: false, code: 'aborted' })
  })

  describe('a stream that is cut off is still metered', () => {
    const req: LlmRequest = {
      system: 'You answer from the data.',
      maxTokens: 100,
      messages: [{ role: 'user', content: '去年各基地的排放量是多少？' }],
    }
    /** An event stream that sends `chunks`, then stays open until the request is aborted. */
    const stalling = (chunks: unknown[]) => (_u: string, init: RequestInit) =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const enc = new TextEncoder()
              for (const c of chunks) controller.enqueue(enc.encode(`data: ${JSON.stringify(c)}\n\n`))
              init.signal?.addEventListener('abort', () => controller.error(new Error('aborted')))
            },
          }),
          { status: 200 },
        ),
      )

    it('estimates input from the request and output from what arrived', async () => {
      const ctl = new AbortController()
      const p = createOpenAiCompatibleProvider({
        ...base,
        fetchImpl: stalling([
          {
            model: 'qwen-plus-2026',
            choices: [
              { delta: { tool_calls: [{ index: 0, id: 'c', function: { name: 'f', arguments: '{"a":1}' } }] } },
            ],
          },
          // The caller leaves on the first text delta.
          { choices: [{ delta: { content: '范围一排放' } }] },
        ]),
      })
      const r = await p.stream({ ...req, signal: ctl.signal }, () => ctl.abort())
      expect(r).toMatchObject({
        ok: false,
        code: 'aborted',
        model: 'qwen-plus-2026',
        usage: { tokensIn: estimateRequestTokens(req), tokensOut: estimateTokens(5 + 7), cached: 0 },
      })
    })

    it('uses the reported usage when it had already arrived', async () => {
      const ctl = new AbortController()
      const p = createOpenAiCompatibleProvider({
        ...base,
        fetchImpl: stalling([
          { choices: [{ delta: { content: 'x' } }] },
          { choices: [], usage: { prompt_tokens: 80, completion_tokens: 12 } },
        ]),
      })
      const seen: string[] = []
      const run = p.stream({ ...req, signal: ctl.signal }, (e) => seen.push(e.delta))
      await vi.waitFor(() => expect(seen).toEqual(['x']))
      await new Promise((r) => setTimeout(r, 5))
      ctl.abort()
      expect(await run).toMatchObject({ code: 'aborted', usage: { tokensIn: 80, tokensOut: 12, cached: 0 } })
    })

    it('its own timeout is metered too; an HTTP error and an unsent request are not', async () => {
      const slow = createOpenAiCompatibleProvider({ ...base, timeoutMs: 10, fetchImpl: stalling([]) })
      const timedOut = await slow.stream(req, () => undefined)
      expect(timedOut).toMatchObject({
        code: 'provider_error',
        usage: { tokensIn: estimateRequestTokens(req), tokensOut: 0 },
      })

      const refused = createOpenAiCompatibleProvider({
        ...base,
        fetchImpl: async () => new Response('overloaded', { status: 503 }),
      })
      expect((await refused.complete(req)).usage).toBeUndefined()

      const gone = new AbortController()
      gone.abort()
      const fetchImpl = vi.fn(stalling([]))
      const unsent = await createOpenAiCompatibleProvider({ ...base, fetchImpl }).complete({
        ...req,
        signal: gone.signal,
      })
      expect(unsent).toMatchObject({ ok: false, code: 'aborted' })
      expect(unsent.usage).toBeUndefined()
      expect(fetchImpl).not.toHaveBeenCalled()
    })
  })

  it('readChatCompletionStream ignores keep-alives and malformed lines', async () => {
    const body = new Response(
      ': ping\n\ndata: not json\n\ndata: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n',
    ).body!
    expect((await readChatCompletionStream(body, () => undefined)).text).toBe('ok')
  })
})

async function makePdf(children: React.ReactNode): Promise<Buffer> {
  const { Document, Page, renderToBuffer } = await import('@react-pdf/renderer')
  return renderToBuffer(React.createElement(Document, null, React.createElement(Page, null, children)))
}

/** A one-page PDF whose page is a single embedded JPEG, the way scanners write them. */
function scannedPdf(jpeg: Buffer): Buffer {
  const head = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n` +
      `4 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    'latin1',
  )
  const tail = Buffer.from(
    `\nendstream\nendobj\n5 0 obj\n<< /Length 30 >>\nstream\nq 595 0 0 842 0 0 cm /Im0 Do Q\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1',
  )
  return Buffer.concat([head, jpeg, tail])
}

/** `pdf` with extra compressed object streams (inflated when the file is parsed) placed before the trailer. */
function withObjectStreams(pdf: Buffer, streams: Buffer[]): Buffer {
  const at = pdf.lastIndexOf('trailer')
  const extra = streams.map((data, i) =>
    Buffer.concat([
      Buffer.from(
        `${100 + i} 0 obj\n<< /Type /ObjStm /N 0 /First 0 /Filter /FlateDecode /Length ${data.length} >>\nstream\n`,
        'latin1',
      ),
      data,
      Buffer.from('\nendstream\nendobj\n', 'latin1'),
    ]),
  )
  return Buffer.concat([pdf.subarray(0, at), ...extra, pdf.subarray(at)])
}

describe('PDF decompression is bounded', () => {
  const MiB = 1024 * 1024
  const jpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(30_000, 0x41),
    Buffer.from([0xff, 0xd9]),
  ])
  const scan = scannedPdf(jpeg)
  const zeros = (bytes: number) => deflateSync(Buffer.alloc(bytes))
  const unreadable = { text: null, images: [] }

  it('reads a file whose streams are within the limits', () => {
    const out = pdfToModelInput(withObjectStreams(scan, [zeros(64 * 1024), deflateSync(Buffer.from('1 0 obj'))]))
    expect(out.images).toHaveLength(1)
    expect(PDF_INFLATE_LIMITS.perStreamBytes).toBeLessThanOrEqual(PDF_INFLATE_LIMITS.totalBytes)
  })

  it('a deflate bomb is not inflated: the file is unreadable', () => {
    // 64 MiB of zeros in about 64 kB: over the per-stream limit.
    const bomb = zeros(64 * MiB)
    expect(bomb.length).toBeLessThan(100_000)
    const before = process.memoryUsage().arrayBuffers
    expect(pdfToModelInput(withObjectStreams(scan, [bomb]))).toEqual(unreadable)
    // Never more than the limit is allocated for it.
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(2 * PDF_INFLATE_LIMITS.perStreamBytes)
  })

  it('many streams that are each small enough are stopped by the total', () => {
    const streams = Array.from({ length: 4 }, () => zeros(MiB))
    const limits = { perStreamBytes: 2 * MiB, totalBytes: 3 * MiB, streams: 100 }
    expect(pdfToModelInput(withObjectStreams(scan, streams), limits)).toEqual(unreadable)
    expect(pdfToModelInput(withObjectStreams(scan, streams.slice(0, 2)), limits).images).toHaveLength(1)
  })

  it('a file with more compressed streams than the cap is unreadable', () => {
    const streams = Array.from({ length: 6 }, () => zeros(16))
    const limits = { ...PDF_INFLATE_LIMITS, streams: 5 }
    expect(pdfToModelInput(withObjectStreams(scan, streams), limits)).toEqual(unreadable)
    expect(pdfToModelInput(withObjectStreams(scan, streams.slice(0, 5)), limits).images).toHaveLength(1)
  })

  it('a corrupt stream is skipped, as before', () => {
    expect(pdfToModelInput(withObjectStreams(scan, [Buffer.from('not deflate data')])).images).toHaveLength(1)
  })
})

describe('PDF evidence for a provider without PDF input', () => {
  it('reads the text layer of a digital PDF, Chinese included', async () => {
    const { Text, Font } = await import('@react-pdf/renderer')
    Font.register({ family: 'NotoSC', src: path.join(process.cwd(), 'api/_fonts/NotoSansSC-Regular.ttf') })
    const pdf = await makePdf([
      React.createElement(
        Text,
        { key: 'zh', style: { fontFamily: 'NotoSC' } },
        '电网上海市电力公司 电费单 计费周期 2026年1月 用电量 12,345.6 千瓦时 合计金额 9,876.50 元',
      ),
      React.createElement(Text, { key: 'en' }, 'Example Energy Ltd invoice: consumption 4,321 kWh for January 2026'),
    ])
    const out = pdfToModelInput(pdf)
    expect(out.images).toEqual([])
    expect(out.text).toContain('用电量 12,345.6 千瓦时')
    expect(out.text).toContain('合计金额 9,876.50 元')
    expect(out.text).toContain('Example Energy Ltd invoice: consumption 4,321 kWh for January 2026')
  }, 60_000)

  it('returns the page images of a scan, and nothing for a file it cannot read', () => {
    const jpeg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(30_000, 0x41),
      Buffer.from([0xff, 0xd9]),
    ])
    const out = pdfToModelInput(scannedPdf(jpeg))
    expect(out.text).toBeNull()
    expect(out.images).toHaveLength(1)
    expect(out.images[0].equals(jpeg)).toBe(true)
    expect(pdfToModelInput(Buffer.from('not a pdf'))).toEqual({ text: null, images: [] })
    const encrypted = Buffer.from('%PDF-1.4\n1 0 obj\n<< >>\nendobj\ntrailer\n<< /Encrypt 9 0 R >>\n%%EOF')
    expect(pdfToModelInput(encrypted)).toEqual({ text: null, images: [] })
  })

  it('parses ToUnicode maps: single codes, ranges and arrays', () => {
    const cmap = parseToUnicode(
      '1 begincodespacerange <0000> <FFFF> endcodespacerange\n' +
        '2 beginbfchar <0003> <0020> <0010> <7535> endbfchar\n' +
        '2 beginbfrange <0020> <0022> <0041> <0030> <0031> [<8D39> <5355>] endbfrange',
    )
    expect(cmap.width).toBe(2)
    expect(cmap.map.get(0x10)).toBe('电')
    expect([0x20, 0x21, 0x22].map((c) => cmap.map.get(c)).join('')).toBe('ABC')
    expect([0x30, 0x31].map((c) => cmap.map.get(c)).join('')).toBe('费单')
  })

  it('the mainland provider sends a PDF as text, a scan to the vision model, and refuses an unreadable one', async () => {
    const { Text } = await import('@react-pdf/renderer')
    const digital = await makePdf(
      React.createElement(Text, null, 'Electricity invoice: consumption 4,321 kWh for January 2026'),
    )
    const base = { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'k', model: 'deepseek-chat' }
    const fetchImpl = vi.fn(
      async (_u: string, _i: RequestInit) =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }), {
          status: 200,
        }),
    )
    const doc = (data: Buffer) => ({
      system: 's',
      maxTokens: 10,
      messages: [
        {
          role: 'user' as const,
          content: [
            { type: 'document' as const, mediaType: 'application/pdf' as const, data: data.toString('base64') },
            { type: 'text' as const, text: 'Extract the value.' },
          ],
        },
      ],
    })
    const text = createOpenAiCompatibleProvider({ ...base, fetchImpl })
    expect(text.supports.pdf).toBe(true)
    expect((await text.complete(doc(digital))).ok).toBe(true)
    const sent = sentBody(fetchImpl.mock.calls[0])
    expect(sent.model).toBe('deepseek-chat')
    expect(sent.messages[1]?.content).toContain('PDF document text:')
    expect(sent.messages[1]?.content).toContain('consumption 4,321 kWh')

    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(30_000, 0x41)])
    // A scan needs the vision model, exactly like an uploaded image.
    expect(await text.complete(doc(scannedPdf(jpeg)))).toMatchObject({ ok: false, code: 'unsupported_input' })
    const vision = createOpenAiCompatibleProvider({ ...base, visionModel: 'qwen-vl-max', fetchImpl })
    expect((await vision.complete(doc(scannedPdf(jpeg)))).ok).toBe(true)
    const scan = sentBody(fetchImpl.mock.calls.at(-1))
    expect(scan.model).toBe('qwen-vl-max')
    const parts = scan.messages[1]?.content as Array<{ image_url: { url: string } }>
    expect(parts[0]?.image_url.url).toMatch(/^data:image\/jpeg;base64,\/9j\//)

    const calls = fetchImpl.mock.calls.length
    expect(await vision.complete(doc(Buffer.from('%PDF-1.4 nothing here')))).toMatchObject({
      ok: false,
      code: 'unsupported_input',
    })
    expect(fetchImpl.mock.calls.length).toBe(calls)
  }, 60_000)
})
