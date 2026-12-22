/**
 * /api/org registries: `GET /api/org?view=…` (orgViews) and
 * `POST /api/org {action, …}` (orgActions), plus the one token-gated public
 * action (publicOrgActions). Entries live in ./actions/*, grouped by area;
 * a name must be defined once (checked at load).
 */
import type { SessionContext } from '../http/context.js'
import type { PublicRegistry, Registry } from '../http/registry.js'
import * as anomalies from './actions/anomalies.js'
import * as assignments from './actions/assignments.js'
import * as assurance from './actions/assurance.js'
import * as comments from './actions/comments.js'
import * as entities from './actions/entities.js'
import * as frameworks from './actions/frameworks.js'
import * as materialTopics from './actions/material-topics.js'
import * as materiality from './actions/materiality.js'
import * as members from './actions/members.js'
import * as notifications from './actions/notifications.js'
import * as periods from './actions/periods.js'
import * as reference from './actions/reference.js'
import * as savedViews from './actions/saved-views.js'
import * as targets from './actions/targets.js'

function merge<Ctx>(kind: string, parts: Array<Registry<Ctx>>): Registry<Ctx> {
  const out: Registry<Ctx> = {}
  for (const part of parts) {
    for (const [name, entry] of Object.entries(part)) {
      if (Object.prototype.hasOwnProperty.call(out, name))
        throw new Error(`/api/org: ${kind} "${name}" is defined twice`)
      out[name] = entry
    }
  }
  return out
}

export const orgViews: Registry<SessionContext> = merge('view', [
  entities.views,
  members.views,
  assignments.views,
  periods.views,
  targets.views,
  materialTopics.views,
  materiality.views,
  comments.views,
  notifications.views,
  assurance.views,
  anomalies.views,
  savedViews.views,
  frameworks.views,
  reference.views,
])

export const orgActions: Registry<SessionContext> = merge('action', [
  entities.actions,
  members.actions,
  assignments.actions,
  periods.actions,
  targets.actions,
  materialTopics.actions,
  materiality.actions,
  comments.actions,
  notifications.actions,
  assurance.actions,
  anomalies.actions,
  savedViews.actions,
  frameworks.actions,
])

/** Reviewed public entries: callable without a session (src/test/node/registry-contract.org.test.ts). */
export const publicOrgActions: PublicRegistry = merge('public action', [assurance.publicActions])
export const publicOrgViews: PublicRegistry = {}
