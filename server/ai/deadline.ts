/**
 * One deadline for a whole AI request (server/ai/session.ts).
 *
 * The serverless platform stops a function at its `maxDuration` (120 s for
 * `api/ai/*.ts`, vercel.json) without running any `finally`: the client gets
 * a cut-off response and the usage row and audit entry are never written. So
 * every request stops itself earlier: at AI_RUN_DEADLINE_MS the session's
 * signal aborts, the provider call in flight ends as `aborted`, no further
 * call starts, and the run finishes in the normal way (final event, usage,
 * audit) with about twenty seconds to spare.
 *
 * The signal is shared by every provider call of the request, so a call is
 * never allowed longer than what is left of the deadline, whatever its own
 * timeout says.
 */

/** Wall-clock budget of one AI request, from the moment the session opens. */
export const AI_RUN_DEADLINE_MS = 100_000

/** The abort reason of a signal that fired because the deadline passed. */
export class AiDeadlineError extends Error {
  constructor() {
    super('AI request deadline exceeded')
    this.name = 'AiDeadlineError'
  }
}

/** True when `signal` is aborted because the request deadline passed (not because the client left). */
export function deadlineExceeded(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true && signal.reason instanceof AiDeadlineError
}

export interface Deadline {
  signal: AbortSignal
  /** Stop the timer (the request is over). */
  clear(): void
}

export function startDeadline(ms: number = AI_RUN_DEADLINE_MS): Deadline {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new AiDeadlineError()), ms)
  return { signal: controller.signal, clear: () => clearTimeout(timer) }
}

/** One signal that aborts when any of the given ones does, with that one's reason. */
export function anySignal(...signals: Array<AbortSignal | undefined>): AbortSignal {
  const present = signals.filter((s): s is AbortSignal => Boolean(s))
  return present.length === 1 && present[0] ? present[0] : AbortSignal.any(present)
}

/** Resolves with the promise, or rejects with the signal's reason as soon as it aborts. */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise
  const reason = (): Error => (signal.reason instanceof Error ? signal.reason : new Error('aborted'))
  if (signal.aborted) return Promise.reject(reason())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(reason())
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (v) => {
        signal.removeEventListener('abort', onAbort)
        resolve(v)
      },
      (e: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(e instanceof Error ? e : new Error(String(e)))
      },
    )
  })
}
