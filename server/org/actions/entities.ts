/**
 * Organisation identity and tree (集团 → 二级单位 → 基地): views `tenant-brand`
 * and `entities`, actions add / update / remove-entity.
 */
import * as crypto from 'crypto'
import { AppError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { audit } from '../../platform/audit.js'
import { assertOwnedAll, wouldCreateCycle } from '../../collection/ownership.js'
import { ENTITY_PARENT_TYPES } from '../../../shared/org/identifiers.js'
import { addEntityBody, removeEntityBody, updateEntityBody } from '../../../shared/contracts/org.js'
import { firstRow, orgAction, viewQuery, VIEW } from '../kit.js'

export const views = {
  /** The organisation's display identity (control plane). Both name forms are returned; the client picks by UI language. */
  'tenant-brand': orgAction({
    permission: VIEW,
    schema: viewQuery('tenant-brand', {}),
    run: async (ctx) => {
      const rows = (await ctx.db`
        SELECT name, name_zh, legal_name, legal_name_zh, thai_name, country, primary_color, secondary_color,
               logo_mark, industry, headquarters, website
        FROM organisations WHERE id = ${ctx.orgId}
      `) as Array<Record<string, unknown>>
      return rows[0] ?? null
    },
  }),
  entities: orgAction({
    permission: VIEW,
    schema: viewQuery('entities', {}),
    run: async (ctx) => ctx.sql`
      SELECT id, parent_id, type, name, code, country, equity, industry, included_from::text AS included_from, created_at
      FROM org_entities WHERE org_id = ${ctx.orgId}
      ORDER BY created_at ASC
    `,
  }),
}

export const actions = {
  'add-entity': orgAction({
    permission: 'admin.org',
    schema: addEntityBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      await assertOwnedAll(sql, orgId, [['org_entities', [b.parent_id]]])
      // A child type sits under an allowed parent type; only the group is a root.
      const allowedParents = Object.prototype.hasOwnProperty.call(ENTITY_PARENT_TYPES, b.type)
        ? ENTITY_PARENT_TYPES[b.type]
        : undefined
      if (!allowedParents) throw new AppError(400, 'invalid_type', { details: { type: b.type } })
      if (b.parent_id) {
        const parents =
          (await sql`SELECT type FROM org_entities WHERE id = ${b.parent_id} AND org_id = ${orgId}`) as Array<{
            type: string
          }>
        const parent = firstRow(parents)
        if (!parent || !allowedParents.includes(parent.type)) {
          throw new AppError(422, 'invalid_parent', { details: { type: b.type, parentType: parent?.type ?? null } })
        }
      } else if (b.type !== 'group') {
        throw new AppError(422, 'invalid_parent', { details: { type: b.type, parentType: null } })
      }
      const id = crypto.randomUUID()
      const [rows] = (await sql.transaction([
        sql`
          INSERT INTO org_entities (id, org_id, parent_id, type, name, code, country, equity, industry, included_from)
          VALUES (${id}, ${orgId}, ${b.parent_id || null}, ${b.type}, ${b.name}, ${b.code || null}, ${b.country || null},
                  ${b.equity ?? null}, ${b.industry || null}, ${b.included_from || null})
          RETURNING id, parent_id, type, name, code, country, equity, industry, included_from::text AS included_from, created_at
        `,
        sql`INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
            VALUES (${orgId}, ${ctx.principal.sub}, 'entity.create', 'org_entity', ${id},
                    ${JSON.stringify({ name: b.name, type: b.type, parent_id: b.parent_id || null })}::jsonb, ${ctx.ip})`,
      ])) as unknown as [Array<Record<string, unknown>>, unknown[]]
      return created(rows[0])
    },
  }),

  'update-entity': orgAction({
    permission: 'admin.org',
    schema: updateEntityBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      await assertOwnedAll(sql, orgId, [['org_entities', [b.id, b.parent_id]]])
      if (b.parent_id && (await wouldCreateCycle(sql, orgId, b.id, b.parent_id))) throw new AppError(409, 'cycle')
      await sql`
        UPDATE org_entities SET
          name     = COALESCE(${b.name ?? null}, name),
          code     = COALESCE(${b.code ?? null}, code),
          country  = COALESCE(${b.country ?? null}, country),
          equity   = COALESCE(${b.equity ?? null}, equity),
          industry = COALESCE(${b.industry ?? null}, industry),
          included_from = COALESCE(${b.included_from ?? null}::date, included_from),
          parent_id = COALESCE(${b.parent_id ?? null}, parent_id)
        WHERE id = ${b.id} AND org_id = ${orgId}
      `
      await audit({
        orgId,
        userId: ctx.principal.sub,
        action: 'entity.update',
        resourceType: 'org_entity',
        resourceId: b.id,
        details: { name: b.name, parent_id: b.parent_id ?? null },
        ip: ctx.ip,
      })
      return { ok: true }
    },
  }),

  'remove-entity': orgAction({
    permission: 'admin.org',
    schema: removeEntityBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      // A unit (or sub-unit) that carries assignments is not deleted: the cascade would drop their data.
      const used = (await sql`
        WITH RECURSIVE sub AS (
          SELECT id FROM org_entities WHERE id = ${b.id} AND org_id = ${orgId}
          UNION SELECT e.id FROM org_entities e JOIN sub ON e.parent_id = sub.id
        ) SELECT count(*)::int AS n FROM question_assignments WHERE entity_id IN (SELECT id FROM sub)
      `) as Array<{ n: number }>
      const n = used[0]?.n ?? 0
      if (n > 0) throw new AppError(409, 'entity_in_use', { details: { assignments: n } })
      await sql`DELETE FROM org_entities WHERE id = ${b.id} AND org_id = ${orgId}`
      await audit({
        orgId,
        userId: ctx.principal.sub,
        action: 'entity.delete',
        resourceType: 'org_entity',
        resourceId: b.id,
        details: {},
        ip: ctx.ip,
      })
      return { ok: true }
    },
  }),
}
