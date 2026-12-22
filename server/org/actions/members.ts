/** Unit membership: view `members`, actions add-member / remove-member. */
import { AppError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { assertOwnedAll } from '../../collection/ownership.js'
import { assertGrant, checkRoleGrant } from '../../access/grants.js'
import { setUserRole } from '../../access/roles.js'
import { addMemberBody, removeMemberBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

export const views = {
  members: orgAction({
    permission: VIEW,
    schema: viewQuery('members', {}),
    run: async (ctx) => ctx.sql`
      SELECT id, user_id, entity_id, email, name, role, created_at
      FROM org_members WHERE org_id = ${ctx.orgId}
      ORDER BY created_at ASC
    `,
  }),
}

export const actions = {
  'add-member': orgAction({
    permission: 'admin.users',
    schema: addMemberBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      await assertOwnedAll(sql, orgId, [
        ['org_entities', [b.entity_id]],
        ['users', [b.user_id]],
      ])
      // One role model: the membership role is a role of this org, granted under
      // the same rules as /api/users (tenant-owned, ≤ caller's rank and
      // permissions, never self). For a linked user it becomes their role.
      const roleRows = (await sql`SELECT id FROM roles WHERE org_id = ${orgId} AND slug = ${b.role}`) as Array<{
        id: string
      }>
      const role = roleRows[0]
      if (!role) throw new AppError(404, 'role_not_found', { details: { role: b.role } })
      assertGrant(await checkRoleGrant(sql, ctx.principal, [role.id], b.user_id || null))
      if (b.user_id) await setUserRole(sql, b.user_id, orgId, b.role, ctx.principal.sub)
      const rows = (await sql`
        INSERT INTO org_members (org_id, user_id, entity_id, email, name, role)
        VALUES (${orgId}, ${b.user_id || null}, ${b.entity_id}, ${b.email.toLowerCase().trim()}, ${b.name}, ${b.role})
        ON CONFLICT (org_id, email, entity_id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role
        RETURNING id, user_id, entity_id, email, name, role, created_at
      `) as Array<Record<string, unknown>>
      return created(rows[0])
    },
  }),

  'remove-member': orgAction({
    permission: 'admin.users',
    schema: removeMemberBody,
    run: async (ctx, b) => {
      await ctx.sql`DELETE FROM org_members WHERE id = ${b.id} AND org_id = ${ctx.orgId}`
      return { ok: true }
    },
  }),
}
