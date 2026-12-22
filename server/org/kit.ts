/**
 * Building blocks for the /api/org registries (server/org/actions/*).
 *
 *   orgAction({ permission, schema, run })      signed-in action / view
 *   publicOrgAction({ schema, run })            token-gated public action
 *   viewQuery('entities', { … })                query schema of a GET view
 *
 * Views and actions are both registry entries (server/http/registry.ts); a
 * view's schema parses the query string, an action's schema the JSON body.
 */
import { z, type ZodType } from 'zod'
import { defineAction, definePublicAction, type ActionDef } from '../http/registry.js'
import type { PublicActionContext, SessionContext } from '../http/context.js'

export type OrgContext = SessionContext

export function orgAction<S extends ZodType, R>(def: ActionDef<OrgContext, S, R>): ActionDef<OrgContext, S, R> {
  return defineAction(def)
}

export function publicOrgAction<S extends ZodType, R>(
  def: Omit<ActionDef<PublicActionContext, S, R>, 'permission'>,
): ActionDef<PublicActionContext, S, R> {
  return definePublicAction(def)
}

const firstValue = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v)

/**
 * Query schema of `?view=<name>&…`. Values arrive as strings (or arrays when a
 * key repeats); build fields with the q.* helpers of server/http/validate.ts.
 */
export function viewQuery<V extends string, T extends z.ZodRawShape>(name: V, shape: T) {
  return z.object({ view: z.preprocess(firstValue, z.literal(name)), ...shape })
}

/** First row of a result, or undefined (rows[0] is typed as always present). */
export function firstRow<T>(rows: readonly T[]): T | undefined {
  return rows.length > 0 ? rows[0] : undefined
}

/** Default permission of a read view: held by every system role. */
export const VIEW = 'dashboard.view'
