/**
 * The report-lifecycle actor (server/reports/lifecycle.ts `Actor`) for a signed-in
 * request. /api/reports, /api/workflow and /api/blockchain act as a person:
 * they authenticate with a session JWT only, so `principal.sub` is a user id.
 */
import type { SessionContext } from '../http/context.js'
import type { Actor } from './lifecycle.js'

export function actorOf(ctx: SessionContext): Actor {
  return {
    id: ctx.principal.sub,
    email: ctx.principal.email,
    permissions: ctx.principal.permissions,
    ip: ctx.ip || null,
  }
}
