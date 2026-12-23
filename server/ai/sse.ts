/**
 * Server-sent events for the assistant (protocol in shared/contracts/ai.ts).
 *
 * `event: <type>` + one line of JSON in `data:`. Headers tell every hop not
 * to buffer or transform the body; a comment line every 15 seconds keeps idle
 * proxies from closing the connection while the model is working.
 */
import type { VercelResponse } from '@vercel/node'
import type { AiStreamEvent } from '../../shared/contracts/ai.js'

export const SSE_PING_INTERVAL_MS = 15_000

export interface EventStream {
  send(event: AiStreamEvent): void
  close(): void
}

type StreamResponse = Pick<VercelResponse, 'setHeader' | 'write' | 'end'> & {
  statusCode: number
  flushHeaders?: () => void
}

export function formatEvent(e: AiStreamEvent): string {
  return `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`
}

export function openEventStream(res: StreamResponse): EventStream {
  res.statusCode = 200
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform')
  res.setHeader('Connection', 'keep-alive')
  // nginx-style proxies (common in front of mainland deployments) buffer responses unless told not to.
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()
  let open = true
  const ping = setInterval(() => {
    if (open) res.write(': ping\n\n')
  }, SSE_PING_INTERVAL_MS)
  return {
    send(event) {
      if (open) res.write(formatEvent(event))
    },
    close() {
      if (!open) return
      open = false
      clearInterval(ping)
      res.end()
    },
  }
}

/** True when the caller asked for one JSON body instead of an event stream. */
export function wantsJson(accept: string | string[] | undefined, streamFlag: boolean | undefined): boolean {
  if (streamFlag === false) return true
  const header = (Array.isArray(accept) ? accept.join(',') : (accept ?? '')).toLowerCase()
  return header.includes('application/json') && !header.includes('text/event-stream')
}
