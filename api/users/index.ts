import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as bcrypt from 'bcryptjs'
import { z } from 'zod'
import { getDb } from '../_db.js'
import { verifyToken, cors, requirePermission } from '../_auth.js'
import { audit, auditIp } from '../_audit.js'
import { checkRoleGrant, checkTargetRank } from '../_grants.js'
import { primaryRole } from '../../shared/access/index.js'

const createUserSchema = z.object({
  email: z.string().email().max(320),
  name: z.string().min(1).max(200).optional(),
  password: z.string().min(6).max(200).optional(),
  roleId: z.string().uuid().optional(),
})
const updateUserSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  isActive: z.boolean().optional(),
  roleIds: z.array(z.string().uuid()).optional(),
})

/**
 * Unified users handler — list, create, update, deactivate.
 * Routes:
 *   GET  /api/users             → list
 *   POST /api/users             → create with a password (SCIM / service accounts;
 *                                 people are invited through /api/invitations)
 *   PUT  /api/users?id=<uuid>   → update (name, isActive, roleIds)
 *   DELETE /api/users?id=<uuid> → deactivate
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const sql = getDb()
  const userId = req.query.id as string | undefined
  const action = String(req.query.action ?? '')

  try {
    // ── Per-user notification preferences (self-edit only) ─────────────
    // GET  /api/users?action=preferences          → load caller's prefs
    // POST /api/users?action=preferences {body}   → upsert caller's prefs
    if (action === 'preferences') {
      if (req.method === 'GET') {
        // Table: db/migrations/0001_handler_ddl.sql (no DDL in request handlers).
        const rows = await sql`
          SELECT email_on_assignment, email_on_review_request, email_on_anomaly,
                 digest_frequency, updated_at
          FROM user_preferences WHERE user_id = ${token.sub}
        ` as Array<{
          email_on_assignment: boolean; email_on_review_request: boolean
          email_on_anomaly: boolean; digest_frequency: string; updated_at: string | null
        }>
        if (rows.length === 0) {
          return res.status(200).json({
            email_on_assignment: true,
            email_on_review_request: true,
            email_on_anomaly: true,
            digest_frequency: 'daily',
            updated_at: null,
          })
        }
        return res.status(200).json(rows[0])
      }
      if (req.method === 'POST' || req.method === 'PUT') {
        // Self-edit only — gating done by token.sub matching the row's user_id.
        // Table: db/migrations/0001_handler_ddl.sql.
        const prefSchema = z.object({
          email_on_assignment: z.boolean().optional(),
          email_on_review_request: z.boolean().optional(),
          email_on_anomaly: z.boolean().optional(),
          digest_frequency: z.enum(['none', 'daily', 'weekly']).optional(),
        })
        const parsed = prefSchema.safeParse(req.body ?? {})
        if (!parsed.success) {
          return res.status(400).json({ error: 'Invalid input', issues: parsed.error.issues })
        }
        const p = parsed.data
        const rows = await sql`
          INSERT INTO user_preferences (
            user_id, email_on_assignment, email_on_review_request, email_on_anomaly,
            digest_frequency, updated_at
          ) VALUES (
            ${token.sub},
            ${p.email_on_assignment ?? true},
            ${p.email_on_review_request ?? true},
            ${p.email_on_anomaly ?? true},
            ${p.digest_frequency ?? 'daily'},
            now()
          )
          ON CONFLICT (user_id) DO UPDATE SET
            email_on_assignment     = COALESCE(${p.email_on_assignment ?? null}, user_preferences.email_on_assignment),
            email_on_review_request = COALESCE(${p.email_on_review_request ?? null}, user_preferences.email_on_review_request),
            email_on_anomaly        = COALESCE(${p.email_on_anomaly ?? null}, user_preferences.email_on_anomaly),
            digest_frequency        = COALESCE(${p.digest_frequency ?? null}, user_preferences.digest_frequency),
            updated_at = now()
          RETURNING email_on_assignment, email_on_review_request, email_on_anomaly, digest_frequency, updated_at
        ` as Array<{
          email_on_assignment: boolean; email_on_review_request: boolean
          email_on_anomaly: boolean; digest_frequency: string; updated_at: string
        }>
        return res.status(200).json(rows[0])
      }
      return res.status(405).json({ error: 'Method not allowed' })
    }

    // GET — list users in org
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT u.id, u.email, u.name, u.avatar_url, u.is_active, u.created_at, u.last_login,
               array_agg(DISTINCT jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug)) AS roles
        FROM users u
        LEFT JOIN user_roles ur ON ur.user_id = u.id
        LEFT JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
        WHERE u.org_id = ${token.org}
        GROUP BY u.id
        ORDER BY u.created_at DESC
      `
      return res.status(200).json(rows.map(u => ({
        ...u,
        roles: (u.roles ?? []).filter((r: { id: string | null }) => r.id !== null),
      })))
    }

    // POST — direct creation (invitations live in /api/invitations)
    if (req.method === 'POST') {
      // Creating users → admin.users.
      const gate = await requirePermission(req, res, 'admin.users')
      if (!gate) return
      try { createUserSchema.parse(req.body) } catch (e) {
        if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
        throw e
      }
      const { email, name, password, roleId } = req.body ?? {}
      if (!email) return res.status(400).json({ error: 'Email required' })
      // The role being handed out must be this org's, and grantable by the caller.
      if (roleId) {
        const g = await checkRoleGrant(sql, gate, [roleId], null)
        if (!g.ok) return res.status(g.status).json({ error: g.error, code: g.code })
      }

      if (!name || !password) return res.status(400).json({ error: 'Name and password required for direct creation' })
      const existing = await sql`SELECT id FROM users WHERE email = ${email.toLowerCase().trim()}`
      if (existing.length > 0) return res.status(409).json({ error: 'Email already registered' })

      const hash = bcrypt.hashSync(password, 10)
      const created = await sql`
        INSERT INTO users (org_id, email, name, password_hash)
        VALUES (${token.org}, ${email.toLowerCase().trim()}, ${name}, ${hash})
        RETURNING id
      ` as Array<{ id: string }>
      const newId = created[0].id
      if (roleId) {
        await sql`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (${newId}, ${roleId}, ${token.sub})`
      }
      await audit({
        orgId: token.org,
        userId: token.sub,
        action: 'user.create',
        resourceType: 'user',
        resourceId: newId,
        details: { email: email.toLowerCase().trim(), name, roleId: roleId ?? null },
        ip: auditIp(req),
      })
      return res.status(201).json(await loadUser(sql, newId))
    }

    // PUT / PATCH — update user
    if (req.method === 'PUT' || req.method === 'PATCH') {
      // Updating user metadata / role assignments → admin.users.
      const gate = await requirePermission(req, res, 'admin.users')
      if (!gate) return
      if (!userId) return res.status(400).json({ error: 'User ID required (pass ?id=)' })
      try { updateUserSchema.parse(req.body) } catch (e) {
        if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
        throw e
      }
      const { name, isActive, roleIds } = req.body ?? {}

      const check = await sql`SELECT id FROM users WHERE id = ${userId} AND org_id = ${token.org}`
      if (check.length === 0) return res.status(404).json({ error: 'User not found' })

      // Role changes: tenant-owned roles only, never above the caller's rank or
      // permissions, never on yourself. Deactivation: not yourself, not a superior.
      if (roleIds !== undefined && Array.isArray(roleIds)) {
        const g = await checkRoleGrant(sql, gate, roleIds, userId)
        if (!g.ok) return res.status(g.status).json({ error: g.error, code: g.code })
      }
      if (isActive !== undefined) {
        if (userId === token.sub) return res.status(403).json({ error: 'You cannot change your own active status', code: 'self_grant' })
        const r = await checkTargetRank(sql, gate, userId)
        if (!r.ok) return res.status(r.status).json({ error: r.error, code: r.code })
      }

      if (name !== undefined) await sql`UPDATE users SET name = ${name} WHERE id = ${userId}`
      if (isActive !== undefined) await sql`UPDATE users SET is_active = ${isActive} WHERE id = ${userId}`
      if (roleIds !== undefined && Array.isArray(roleIds)) {
        await sql`DELETE FROM user_roles WHERE user_id = ${userId}`
        for (const rid of roleIds) {
          await sql`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (${userId}, ${rid}, ${token.sub})`
        }
        // One role model: entity memberships mirror the user's most senior role.
        await syncMembershipRole(sql, userId)
        // Role assignments are security-critical — log them separately from
        // the broader user.update so they're easy to filter on in the UI.
        await audit({
          orgId: token.org,
          userId: token.sub,
          action: 'user.roles_change',
          resourceType: 'user',
          resourceId: userId,
          details: { roleIds },
          ip: auditIp(req),
        })
      }
      if (name !== undefined || isActive !== undefined) {
        await audit({
          orgId: token.org,
          userId: token.sub,
          action: 'user.update',
          resourceType: 'user',
          resourceId: userId,
          details: { name, isActive },
          ip: auditIp(req),
        })
      }
      return res.status(200).json(await loadUser(sql, userId))
    }

    // DELETE — deactivate
    if (req.method === 'DELETE') {
      // Deactivating users → admin.users.
      const gate = await requirePermission(req, res, 'admin.users')
      if (!gate) return
      if (!userId) return res.status(400).json({ error: 'User ID required (pass ?id=)' })
      if (userId === token.sub) return res.status(403).json({ error: 'You cannot deactivate yourself', code: 'self_grant' })
      const r = await checkTargetRank(sql, gate, userId)
      if (!r.ok) return res.status(r.status).json({ error: r.error, code: r.code })
      await sql`UPDATE users SET is_active = false WHERE id = ${userId} AND org_id = ${token.org}`
      await audit({
        orgId: token.org, userId: token.sub, action: 'user.deactivate',
        resourceType: 'user', resourceId: userId, details: {}, ip: auditIp(req),
      })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[users]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Request failed' })
  }
}

/** Keep org_members.role equal to the user's most senior role (shared/access rank). */
export async function syncMembershipRole(sql: ReturnType<typeof getDb>, userId: string): Promise<void> {
  const rows = await sql`
    SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ${userId}
  ` as Array<{ slug: string }>
  if (rows.length === 0) return
  const slugs = rows.map(r => r.slug)
  const slug = primaryRole(slugs)?.slug ?? slugs[0]
  await sql`UPDATE org_members SET role = ${slug} WHERE user_id = ${userId} AND role IS DISTINCT FROM ${slug}`
}

async function loadUser(sql: ReturnType<typeof getDb>, id: string) {
  const full = await sql`
    SELECT u.id, u.email, u.name, u.avatar_url, u.is_active, u.created_at, u.last_login,
           array_agg(DISTINCT jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug)) AS roles
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
    WHERE u.id = ${id}
    GROUP BY u.id
  `
  return {
    ...full[0],
    roles: (full[0].roles ?? []).filter((r: { id: string | null }) => r.id !== null),
  }
}
