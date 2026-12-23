/**
 * The assistant transport (src/lib/api/aiStream.ts): server-sent-event
 * parsing, the event contract, and the automatic fallback to the JSON form
 * when the stream does not open. Mocked network only.
 */
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { askAssistant, createSseParser, parseStreamEvent, type AiStreamEvent } from '../../lib/api/aiStream'
import { ApiError } from '../../lib/http/client'
import { server } from '../server'
import { LABEL, liveStream, result, runEvents, sseResponse, wire } from '../aiFixtures'

const input = { messages: [{ role: 'user' as const, content: 'What were Scope 1 emissions?' }] }

function collect() {
  const events: AiStreamEvent[] = []
  return { events, onEvent: (e: AiStreamEvent) => events.push(e), signal: new AbortController().signal }
}

describe('createSseParser', () => {
  const parse = (chunks: string[]) => {
    const out: Array<[string, string]> = []
    const p = createSseParser((event, data) => out.push([event, data]))
    chunks.forEach((c) => p.feed(c))
    p.flush()
    return out
  }

  it('reassembles events split anywhere, including inside a line', () => {
    const body = 'event: text\ndata: {"delta":"Hello"}\n\nevent: text\ndata: {"delta":" world"}\n\n'
    for (const size of [1, 3, 7, 200]) {
      const chunks = body.match(new RegExp(`[^]{1,${size}}`, 'g')) ?? []
      expect(parse(chunks)).toEqual([
        ['text', '{"delta":"Hello"}'],
        ['text', '{"delta":" world"}'],
      ])
    }
  })

  it('skips comment lines (the keep-alive ping) and understands CRLF', () => {
    expect(parse([': ping\r\n\r\nevent: reset\r\ndata: {}\r\n\r\n'])).toEqual([['reset', '{}']])
  })

  it('emits a last event that has no closing blank line', () => {
    expect(parse(['event: usage\ndata: {"tokensIn":1,"tokensOut":2,"cached":0}'])).toEqual([
      ['usage', '{"tokensIn":1,"tokensOut":2,"cached":0}'],
    ])
  })
})

describe('parseStreamEvent', () => {
  it('returns typed events for the contract and null for anything else', () => {
    expect(parseStreamEvent('text', '{"delta":"a"}')).toEqual({ event: 'text', data: { delta: 'a' } })
    expect(parseStreamEvent('text', '{"delta":1}')).toBeNull()
    expect(parseStreamEvent('text', 'not json')).toBeNull()
    expect(parseStreamEvent('future_event', '{}')).toBeNull()
    expect(parseStreamEvent('constructor', '{}')).toBeNull()
  })
})

describe('askAssistant', () => {
  it('reports every event of a stream in order and resolves with the final answer', async () => {
    const seen: Array<{ accept: string | null; body: unknown }> = []
    server.use(
      http.post('/api/ai/assistant', async ({ request }) => {
        seen.push({ accept: request.headers.get('accept'), body: await request.json() })
        return sseResponse(runEvents())
      }),
    )
    const c = collect()
    const out = await askAssistant({ ...input, context: { route: '/workflow/review', scope: 'page' } }, c)
    expect(seen).toHaveLength(1)
    expect(seen[0]?.accept).toBe('text/event-stream')
    expect(seen[0]?.body).toEqual({ ...input, context: { route: '/workflow/review', scope: 'page' } })
    expect(c.events.map((e) => e.event)).toEqual([
      'start',
      'tool',
      'tool',
      'citations',
      'text',
      'text',
      'actions',
      'usage',
      'done',
    ])
    expect(out.transport).toBe('stream')
    expect(out.label).toEqual(LABEL)
    expect(out.result.text).toBe(result().text)
  })

  it('falls back to the JSON form when the stream does not open (network failure)', async () => {
    const bodies: Array<{ stream?: boolean }> = []
    server.use(
      http.post('/api/ai/assistant', async ({ request }) => {
        const body = (await request.json()) as { stream?: boolean }
        bodies.push(body)
        if (body.stream === false) return HttpResponse.json({ ...result(), ...LABEL })
        return HttpResponse.error()
      }),
    )
    const c = collect()
    const out = await askAssistant(input, c)
    expect(bodies.map((b) => b.stream)).toEqual([undefined, false])
    expect(out.transport).toBe('json')
    expect(out.label).toEqual(LABEL)
    // The JSON body is replayed as the two events a caller needs.
    expect(c.events.map((e) => e.event)).toEqual(['start', 'done'])
  })

  it('falls back when a proxy swallows the stream (200, no events)', async () => {
    let calls = 0
    server.use(
      http.post('/api/ai/assistant', async ({ request }) => {
        calls++
        const body = (await request.json()) as { stream?: boolean }
        if (body.stream === false) return HttpResponse.json({ ...result(), ...LABEL })
        return new HttpResponse('', { headers: { 'Content-Type': 'text/event-stream' } })
      }),
    )
    const out = await askAssistant(input, collect())
    expect(calls).toBe(2)
    expect(out.transport).toBe('json')
  })

  it('accepts a JSON body answered in place of the stream', async () => {
    server.use(http.post('/api/ai/assistant', () => HttpResponse.json({ ...result(), ...LABEL })))
    const c = collect()
    const out = await askAssistant(input, c)
    expect(out.transport).toBe('json')
    expect(c.events.at(-1)?.event).toBe('done')
  })

  it.each([
    [403, 'ai_disabled'],
    [403, 'demo_read_only'],
    [402, 'trial_expired'],
    [503, 'ai_not_configured'],
    [429, 'rate_limited'],
    [429, 'ai_budget_exceeded'],
  ])('does not retry a refusal (%i %s)', async (status, code) => {
    let calls = 0
    server.use(
      http.post('/api/ai/assistant', () => {
        calls++
        return HttpResponse.json({ error: 'refused', code, retryAfter: 30 }, { status })
      }),
    )
    const err = await askAssistant(input, collect()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe(code)
    expect(calls).toBe(1)
  })

  it('reports an interrupted stream when it ends after text but before `done`', async () => {
    server.use(http.post('/api/ai/assistant', () => sseResponse(runEvents().slice(0, 5))))
    const err = await askAssistant(input, collect()).catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('stream_interrupted')
  })

  it('stops reading when aborted', async () => {
    const live = liveStream()
    server.use(http.post('/api/ai/assistant', () => live.response))
    const ctrl = new AbortController()
    const events: AiStreamEvent[] = []
    const pending = askAssistant(input, { signal: ctrl.signal, onEvent: (e) => events.push(e) })
    live.push(...runEvents().slice(0, 2))
    await expect.poll(() => events.length).toBe(2)
    ctrl.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('ignores unknown and malformed events in a stream', async () => {
    const body = `event: mystery\ndata: {"x":1}\n\nevent: text\ndata: oops\n\n${wire(runEvents())}`
    server.use(
      http.post(
        '/api/ai/assistant',
        () => new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } }),
      ),
    )
    const c = collect()
    await askAssistant(input, c)
    expect(c.events).toHaveLength(runEvents().length)
  })
})
