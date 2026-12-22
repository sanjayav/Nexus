/**
 * Action / view registries behind one URL (S3): `/api/org?view=…`,
 * `POST /api/org {action, …}`, `/api/workflow`, `/api/reports`, … keep their
 * URLs while each view / action becomes a typed entry:
 *
 *   export const actions = {
 *     'create-entity': defineAction({
 *       permission: 'org.entities.manage',
 *       schema: z.object({ name: z.string().min(1).max(200), … }),
 *       run: (ctx, input) => createEntity(ctx, input),
 *     }),
 *   } satisfies Registry<SessionContext>
 *
 *   route({ auth: 'session' }).post({ handler: ctx => dispatch(actions, ctx, ctx.req.body, 'action') })
 *
 * Every entry declares
 *   - `permission`: a permission key, `{ allOf: [...] }`, `{ anyOf: [...] }`,
 *     `'member'` (any signed-in member of the organisation; the handler scopes
 *     by entity / ownership itself) or `'public'` (token-gated public link,
 *     dispatched from a public route);
 *   - `schema`: zod for the whole input (body for actions, query for views).
 * src/test/node/registry-contract.test.ts checks both for every registry.
 */
import { ZodError, type z, type ZodType } from 'zod'
import { AppError, httpError } from './errors.js'
import type { PublicActionContext } from './context.js'

/** A permission key (`resource.action`, shared/access). */
export type PermissionKey = `${string}.${string}`

export type PermissionRule =
  PermissionKey | { allOf: readonly string[] } | { anyOf: readonly string[] } | 'member' | 'public'

export interface ActionDef<Ctx, S extends ZodType, R> {
  permission: PermissionRule
  schema: S
  run: (ctx: Ctx, input: z.output<S>) => Promise<R> | R
}

/** Identity helper that keeps the schema → input inference. */
export function defineAction<Ctx, S extends ZodType, R>(def: ActionDef<Ctx, S, R>): ActionDef<Ctx, S, R> {
  return def
}

/**
 * A token-gated public entry (QR-code verify, share link, assurance upload,
 * ticketed download): `permission: 'public'` and a typed PublicActionContext
 * (request locale from Accept-Language, no principal). Dispatch it only from
 * a public route, and list it in the area's reviewed public list
 * (src/test/node/registry-contract.*.test.ts).
 */
export function definePublicAction<S extends ZodType, R>(
  def: Omit<ActionDef<PublicActionContext, S, R>, 'permission'>,
): ActionDef<PublicActionContext, S, R> {
  return { ...def, permission: 'public' }
}

/** Registry of public entries. */
export type PublicRegistry = Registry<PublicActionContext>

/** Erased entry type for storage in a registry object. */
export interface RegistryEntry<Ctx> {
  permission: PermissionRule
  schema: ZodType
  run: (ctx: Ctx, input: never) => unknown
}

export type Registry<Ctx> = Record<string, RegistryEntry<Ctx>>

interface PermissionHolder {
  can?: (permission: string) => boolean
}

/** True when the caller satisfies the rule. `'public'` and `'member'` need no permission. */
export function satisfies(rule: PermissionRule, ctx: PermissionHolder): boolean {
  if (rule === 'public' || rule === 'member') return true
  const can = (p: string) => Boolean(ctx.can?.(p))
  if (typeof rule === 'string') return can(rule)
  if ('allOf' in rule) return rule.allOf.every(can)
  return rule.anyOf.some(can)
}

export function requiredOf(rule: PermissionRule): readonly string[] {
  if (rule === 'public' || rule === 'member') return []
  if (typeof rule === 'string') return [rule]
  return 'allOf' in rule ? rule.allOf : rule.anyOf
}

/**
 * Look up `input[key]` in the registry, check the permission, parse the input
 * with the entry's schema (ZodError → 400 invalid_body / invalid_query via the
 * kernel) and run it. Unknown names → 400 unknown_action / unknown_view.
 */
export function dispatch<Ctx extends PermissionHolder>(
  registry: Registry<Ctx>,
  ctx: Ctx,
  input: unknown,
  key: 'action' | 'view' = 'action',
): unknown {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const value: unknown = Array.isArray(raw[key]) ? (raw[key] as unknown[])[0] : raw[key]
  const name = typeof value === 'string' ? value : ''
  const entry = Object.prototype.hasOwnProperty.call(registry, name) ? registry[name] : undefined
  if (!entry)
    throw httpError.badRequest(key === 'view' ? 'unknown_view' : 'unknown_action', { details: { [key]: name } })
  if (!satisfies(entry.permission, ctx)) {
    throw httpError.forbidden('forbidden', { details: { required: requiredOf(entry.permission) } })
  }
  const result = entry.schema.safeParse(raw)
  if (!result.success) throw invalid(result.error, key)
  return entry.run(ctx, result.data as never)
}

function invalid(e: ZodError, key: 'action' | 'view'): AppError {
  return new AppError(400, key === 'view' ? 'invalid_query' : 'invalid_body', {
    details: {
      issues: e.issues
        .slice(0, 10)
        .map((i) => ({ path: i.path.map(String).join('.'), code: i.code, message: i.message })),
    },
  })
}

/** Shape the contract tests read. */
export function registryMeta<Ctx>(
  registry: Registry<Ctx>,
): Array<{ name: string; permission: PermissionRule; hasSchema: boolean }> {
  return Object.entries(registry).map(([name, e]) => ({
    name,
    permission: e.permission,
    hasSchema: typeof (e.schema as { safeParse?: unknown } | undefined)?.safeParse === 'function',
  }))
}
