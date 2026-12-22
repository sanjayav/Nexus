import { z } from 'zod'
import { defineRoute } from '../server/http/route.js'
import { q } from '../server/http/validate.js'
import { toCsv } from '../shared/csv.js'
import { countAuditEntries, listAuditEntries, type AuditFilter } from '../server/audit/repo.js'

/**
 * Audit log explorer. Gated `audit.view` — admin-only.
 *
 *   GET /api/audit?from=&to=&actorId=&actions=&resourceTypes=&limit=&offset=
 *   GET /api/audit?format=csv&...                — CSV download (≤ 500 rows)
 *
 * Multi-select params (`actions`, `resourceTypes`) accept a comma list
 * (`actions=auth.login,user.create`) or the bracketed form
 * (`actions[]=auth.login&actions[]=user.create`) the frontend sometimes emits.
 */
const DEFAULT_LIMIT = 50
const MAX_LIMIT = 500

const query = z.object({
  from: q.string(40).optional(),
  to: q.string(40).optional(),
  actorId: q.uuid().optional(),
  actions: q.list(),
  'actions[]': q.list(),
  resourceTypes: q.list(),
  'resourceTypes[]': q.list(),
  format: q.enum(['json', 'csv']).optional(),
  limit: q.int(1, 1_000_000).optional(),
  offset: q.int(0).optional(),
})

export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'audit.view',
  query,
  handler: async (ctx) => {
    const p = ctx.query
    const filter: AuditFilter = {
      from: p.from ?? null,
      to: p.to ?? null,
      actorId: p.actorId ?? null,
      actions: [...p.actions, ...p['actions[]']],
      resourceTypes: [...p.resourceTypes, ...p['resourceTypes[]']],
    }
    const csv = p.format === 'csv'
    const limit = csv ? MAX_LIMIT : Math.min(MAX_LIMIT, p.limit ?? DEFAULT_LIMIT)
    const offset = csv ? 0 : (p.offset ?? 0)
    // audit_log lives with users in the control-plane database (server/platform/audit.ts writes it there).
    const rows = await listAuditEntries(ctx.db, ctx.orgId, filter, limit, offset)

    if (csv) {
      const header = [
        'created_at',
        'actor',
        'actor_email',
        'action',
        'resource_type',
        'resource_id',
        'ip_address',
        'details',
      ]
      const body = toCsv([
        header,
        ...rows.map((r) => [
          r.created_at,
          r.user_name ?? '',
          r.user_email ?? '',
          r.action,
          r.resource_type,
          r.resource_id ?? '',
          r.ip_address ?? '',
          r.details ?? {},
        ]),
      ])
      // Buffer, so the leading BOM goes out as exactly the bytes EF BB BF.
      return ctx.send.file({
        bytes: Buffer.from(body, 'utf8'),
        contentType: 'text/csv; charset=utf-8',
        filename: `audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
      })
    }

    // Total for paging — separate query so the slice query stays fast.
    const total = await countAuditEntries(ctx.db, ctx.orgId, filter)

    return { rows, total, limit, offset }
  },
})
