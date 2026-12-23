import { route } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import { describeError, log } from '../../server/http/log.js'
import { t } from '../../server/i18n/messages.js'
import { aiGate } from '../../server/ai/llm.js'
import { withAi } from '../../server/ai/session.js'
import { anySignal, deadlineExceeded } from '../../server/ai/deadline.js'
import { budgetState } from '../../server/ai/usage.js'
import { runAssistant } from '../../server/ai/assistant/loop.js'
import { openEventStream, wantsJson } from '../../server/ai/sse.js'
import {
  AI_STREAM_PROTOCOL_VERSION,
  aiAssistantRequestSchema,
  type AiAssistantResponse,
  type AiAvailability,
  type AiStreamEvent,
} from '../../shared/contracts/ai.js'

/**
 * The AI assistant (shared/contracts/ai.ts has the full protocol).
 *
 * POST /api/ai/assistant — one turn of the conversation. The server runs a
 *   read-only tool loop over the caller's own data (server/ai/assistant) and
 *   answers as server-sent events, or as one JSON body when the request says
 *   `Accept: application/json` or `"stream": false`. Refusals decided before
 *   the first byte (gate, limits, budget) are ordinary JSON errors.
 * GET  /api/ai/assistant — whether the caller can use it right now, and the
 *   label to show. No model call, no limits consumed.
 *
 * One run has one deadline (server/ai/deadline.ts), well inside the
 * function's time limit: a run that reaches it ends with an in-band
 * `ai_timeout` error and a normal `done`. The usage row and the audit entry
 * are written before `done` is sent, so they exist whenever the client saw
 * the stream finish.
 *
 * Any signed-in person may ask; each tool enforces the permission of the
 * endpoint it mirrors, so the assistant can never show more than the pages
 * do. People only (no API keys). In the public demo it is refused unless the
 * deployment sets PUBLIC_DEMO_AI=on, and then runs under a per-IP limit and a
 * shared daily budget (server/ai/session.ts).
 */
const UNAVAILABLE = new Set(['ai_disabled', 'ai_not_configured', 'demo_read_only', 'trial_expired'])

export default route({ auth: 'session' })
  .get({
    apiKeys: false,
    handler: async (ctx): Promise<AiAvailability> => {
      ctx.header('Cache-Control', 'private, no-store')
      const label = t(ctx.locale, 'ai.label')
      try {
        const gate = await aiGate(ctx, { demoAssistant: true })
        let remaining: number | null = null
        try {
          remaining = (await budgetState(ctx.sql, ctx.orgId, { demo: gate.demo })).remaining
        } catch (err) {
          log.warn('ai_budget_unreadable', { requestId: ctx.requestId, ...describeError(err) })
        }
        return {
          available: true,
          reason: null,
          demo: gate.demo,
          provider: gate.provider.id,
          model: gate.provider.model || null,
          supports: { ...gate.provider.supports, streaming: true },
          budgetRemaining: remaining,
          locale: gate.locale,
          ai_label: t(gate.locale, 'ai.label'),
        }
      } catch (err) {
        if (!(err instanceof AppError) || !UNAVAILABLE.has(err.code)) throw err
        return {
          available: false,
          reason: err.code as AiAvailability['reason'],
          demo: ctx.principal.readOnly?.reason === 'public_demo',
          provider: null,
          model: null,
          supports: { pdf: false, images: false, streaming: false },
          budgetRemaining: null,
          locale: ctx.locale,
          ai_label: label,
        }
      }
    },
  })
  .post({
    apiKeys: false,
    body: aiAssistantRequestSchema,
    handler: async (ctx) => {
      const { messages, context, stream } = ctx.body
      if (messages.at(-1)?.role !== 'user') throw httpError.badRequest('ai_last_message_not_user')
      return withAi(ctx, { feature: 'assistant', demoAssistant: true }, async (ai) => {
        ai.about('ai_assistant', null, { route: context?.route?.slice(0, 120), turns: messages.length })
        // The run stops when the browser goes away or the request deadline passes, whichever is first.
        const abort = new AbortController()
        const signal = anySignal(abort.signal, ai.signal)
        const run = (emit: (e: AiStreamEvent) => void) =>
          runAssistant({
            ctx,
            provider: ai.provider,
            locale: ai.locale,
            demo: ai.demo,
            messages,
            context,
            emit,
            usage: () => ai.usage(),
            signal,
          })

        if (wantsJson(ctx.req.headers.accept, stream)) {
          const result = await run(() => undefined)
          if (result.stopReason === 'error') ai.outcome('error')
          ai.about('ai_assistant', null, { steps: result.steps.length, stop_reason: result.stopReason })
          const body: AiAssistantResponse = { ...result, ...ai.label() }
          return body
        }

        return ctx.send.stream(async (res) => {
          // The browser closing the stream stops the model call.
          res.on('close', () => abort.abort())
          const events = openEventStream(res)
          // `done` ends the stream for the client, and the platform may freeze the function right
          // after the response ends: it is held back until the usage row and the audit entry are written.
          let done: AiStreamEvent | null = null
          try {
            events.send({
              event: 'start',
              data: { v: AI_STREAM_PROTOCOL_VERSION, requestId: ctx.requestId, ...ai.label() },
            })
            const result = await run((e) => {
              if (e.event === 'done') done = e
              else events.send(e)
            })
            if (result.stopReason === 'error')
              ai.outcome(abort.signal.aborted && !deadlineExceeded(signal) ? 'aborted' : 'error')
            ai.about('ai_assistant', null, { steps: result.steps.length, stop_reason: result.stopReason })
          } catch (err) {
            // Headers are sent: report the failure in-band, then end the stream.
            ai.outcome('error')
            log.error('ai_assistant_stream_failed', { requestId: ctx.requestId, ...describeError(err) })
            const error = { code: 'ai_provider_failed', message: t(ai.locale, 'ai.assistant.failed'), retryable: true }
            events.send({ event: 'error', data: error })
            done = {
              event: 'done',
              data: {
                text: '',
                citations: [],
                actions: [],
                followUps: [],
                steps: [],
                stopReason: 'error',
                numerals: { verified: true, unverified: [] },
                usage: ai.usage(),
                error,
              },
            }
          } finally {
            // Never throws; a failed ledger write is logged and the answer still ends normally.
            await ai.settle()
            if (done) events.send(done)
            events.close()
          }
        })
      })
    },
  })
