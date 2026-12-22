/**
 * Zod building blocks for route schemas.
 *
 * Query strings arrive as `string | string[] | undefined` (Vercel / dev-api
 * repeat a key as an array); the q.* helpers take the first value, trim it
 * and coerce. Body fields use the plain zod types plus `uuid` / `isoDate`.
 */
import { z } from 'zod'

/** Any RFC-4122-shaped id. Seeded demo ids are not v4, so z.uuid() (v4/v7 strict) would refuse them. */
export const uuid = z.guid()
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
export const email = z.string().trim().toLowerCase().pipe(z.email().max(320))

const first = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v)
const trimmed = (v: unknown): unknown => {
  const x = first(v)
  if (typeof x !== 'string') return x
  const t = x.trim()
  return t === '' ? undefined : t
}

/** Query-string field helpers. Missing / empty → undefined (use .optional() or a default). */
export const q = {
  string: (max = 500) => z.preprocess(trimmed, z.string().max(max)),
  uuid: () => z.preprocess(trimmed, uuid),
  int: (min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) =>
    z.preprocess(trimmed, z.coerce.number().int().min(min).max(max)),
  bool: () =>
    z.preprocess((v) => {
      const x = trimmed(v)
      if (x === undefined) return undefined
      if (x === 'true' || x === '1') return true
      if (x === 'false' || x === '0') return false
      return x
    }, z.boolean()),
  enum: <const T extends readonly [string, ...string[]]>(values: T) => z.preprocess(trimmed, z.enum(values)),
  isoDate: () => z.preprocess(trimmed, isoDate),
  /** Comma-separated list (`?ids=a,b`) or a repeated key (`?ids=a&ids=b`). */
  list: (max = 200) =>
    z.preprocess(
      (v) => {
        if (v === undefined) return []
        const parts = (Array.isArray(v) ? v : [v])
          .flatMap((x) => String(x).split(','))
          .map((s) => s.trim())
          .filter(Boolean)
        return parts
      },
      z.array(z.string().max(200)).max(max),
    ),
}

/** A query object; unknown keys are allowed (clients add cache-busters). */
export const query = <T extends z.ZodRawShape>(shape: T) => z.object(shape)
