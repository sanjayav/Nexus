/**
 * Structured server logging. One JSON line per event so Vercel log search can
 * filter by requestId / route / code. Never log secrets, tokens or bodies.
 */
type Level = 'info' | 'warn' | 'error'

export interface LogFields {
  requestId?: string
  route?: string
  method?: string
  status?: number
  code?: string
  /** A thrown value; logged as `error` + `stack` (describeError). */
  err?: unknown
  [key: string]: unknown
}

function emit(level: Level, msg: string, fields: LogFields): void {
  // `err` (any thrown value) is reduced to its message and first stack frames.
  const { err, ...rest } = fields
  const described = err === undefined ? {} : describeError(err)
  const line = JSON.stringify({ level, msg, ...rest, ...described, at: new Date().toISOString() })
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.warn(line)
}

export const log = {
  info: (msg: string, fields: LogFields = {}) => emit('info', msg, fields),
  warn: (msg: string, fields: LogFields = {}) => emit('warn', msg, fields),
  error: (msg: string, fields: LogFields = {}) => emit('error', msg, fields),
}

/** Message + first stack frames of an unknown thrown value, for logs only. */
export function describeError(thrown: unknown): { error: string; stack?: string } {
  if (thrown instanceof Error) {
    return { error: `${thrown.name}: ${thrown.message}`, stack: thrown.stack?.split('\n').slice(1, 6).join('\n') }
  }
  if (typeof thrown === 'string') return { error: thrown }
  try {
    return { error: JSON.stringify(thrown) }
  } catch {
    return { error: 'unserialisable value thrown' }
  }
}
