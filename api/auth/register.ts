import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as bcrypt from 'bcryptjs'
import * as crypto from 'crypto'
import { z } from 'zod'
import { getDb } from '../_db.js'
import { signToken, cors } from '../_auth.js'
import { checkRateLimit, clientIp } from '../_rateLimit.js'
import { loadSessionUser } from '../_session.js'
import { effectiveStatus, hashInviteToken } from '../_invitations.js'
import { systemRole } from '../../shared/access/index.js'
import { orgRegion } from '../../shared/regions.js'

/**
 * /api/auth/register — accept an invitation (the `/register?token=` link).
 *
 *   GET  ?token=…                         → what the invitation is for (public, rate-limited)
 *   POST {token, name, password, consent} → creates the user, their role and their
 *                                           entity membership in ONE statement, marks the
 *                                           invitation accepted and returns a session.
 *
 * There is no open self-registration: organisations are provisioned by a
 * platform operator (/api/platform/tenants), whose first-admin invitation is
 * accepted here like any other.
 */
const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/)
const acceptSchema = z.object({
  token: tokenSchema,
  name: z.string().trim().min(1).max(200),
  password: z.string().min(8).max(200),
  consent: z.literal(true),
  locale: z.enum(['en', 'zh']).optional(),
})

interface InviteRow {
  id: string; org_id: string; email: string; name: string | null; status: string; expires_at: string; revoked_at: string | null
  role_id: string | null; role_slug: string | null; role_name: string | null; entity_id: string | null; entity_name: string | null
  locale: string | null; invited_by: string | null; kind: string
  org_name: string; org_name_zh: string | null; org_status: string; org_region: string | null; market: string | null
}

async function findInvitation(sql: ReturnType<typeof getDb>, token: string): Promise<InviteRow | null> {
  const rows = await sql`
    SELECT i.id, i.org_id, i.email, i.name, i.status, i.expires_at, i.revoked_at, i.role_id, i.entity_id, i.locale,
           i.invited_by, i.kind, r.slug AS role_slug, r.name AS role_name, e.name AS entity_name,
           o.name AS org_name, o.name_zh AS org_name_zh, o.status AS org_status, o.region AS org_region, s.market
    FROM invitations i
    JOIN organisations o ON o.id = i.org_id
    LEFT JOIN org_settings s ON s.org_id = i.org_id
    LEFT JOIN roles r ON r.id = i.role_id AND r.org_id = i.org_id
    LEFT JOIN org_entities e ON e.id = i.entity_id AND e.org_id = i.org_id
    WHERE i.token_hash = ${hashInviteToken(token)}
    LIMIT 1
  ` as InviteRow[]
  return rows[0] ?? null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  const sql = getDb()

  if (req.method === 'GET') {
    if (!(await checkRateLimit(req, res, { key: `invite-lookup:${clientIp(req)}`, windowSeconds: 60, max: 30, failClosed: true }))) return
    const token = tokenSchema.safeParse(req.query.token)
    if (!token.success) return res.status(404).json({ error: 'Invitation not found', code: 'invalid' })
    try {
      const inv = await findInvitation(sql, token.data)
      if (!inv) return res.status(404).json({ error: 'Invitation not found', code: 'invalid' })
      const sys = systemRole(inv.role_slug)
      return res.status(200).json({
        status: inv.org_status === 'suspended' ? 'suspended' : effectiveStatus(inv),
        email: inv.email,
        name: inv.name,
        orgName: inv.org_name,
        orgNameZh: inv.org_name_zh,
        market: inv.market === 'cn' ? 'cn' : 'global',
        roleSlug: inv.role_slug,
        roleName: inv.role_name,
        roleNameZh: sys?.nameZh ?? null,
        entityName: inv.entity_name,
        expiresAt: new Date(inv.expires_at).toISOString(),
        locale: inv.locale,
      })
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[auth/register GET]', err instanceof Error ? err.message : err)
      return res.status(500).json({ error: 'Could not load the invitation' })
    }
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (!(await checkRateLimit(req, res, { key: `register:${clientIp(req)}`, windowSeconds: 600, max: 10, failClosed: true }))) return

  const parsed = acceptSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.token) return res.status(403).json({ error: 'Nexus organisations are created by invitation only.', code: 'signup_closed' })
    if (b.consent !== true) return res.status(422).json({ error: 'Consent is required', code: 'consent_required' })
    return res.status(400).json({ error: 'Invalid input', issues: parsed.error.issues })
  }
  const { token, name, password, locale } = parsed.data

  try {
    const inv = await findInvitation(sql, token)
    if (!inv) return res.status(404).json({ error: 'Invitation not found', code: 'invalid' })
    if (inv.org_status === 'suspended') return res.status(403).json({ error: 'This organisation has been suspended', code: 'tenant_suspended' })
    const status = effectiveStatus(inv)
    if (status !== 'pending') return res.status(410).json({ error: `Invitation ${status}`, code: status })
    if (!inv.role_id) return res.status(409).json({ error: 'Invitation has no role', code: 'role_missing' })

    const taken = await sql`SELECT 1 FROM users WHERE lower(email) = lower(${inv.email})` as unknown[]
    if (taken.length) return res.status(409).json({ error: 'An account already exists for this email', code: 'email_taken' })

    const userId = crypto.randomUUID()
    const hash = bcrypt.hashSync(password, 10)
    const userLocale = locale ?? inv.locale ?? (inv.market === 'cn' ? 'zh' : null)
    // One statement: the invitation flips to accepted only if it is still
    // pending and unexpired, and the user / role / membership rows are created
    // from it — a concurrent second accept inserts nothing.
    const results = await sql.transaction([
      sql`
        WITH inv AS (
          UPDATE invitations SET status = 'accepted', accepted_at = now()
          WHERE id = ${inv.id} AND status = 'pending' AND revoked_at IS NULL AND expires_at > now()
          RETURNING org_id, lower(email) AS email, role_id, entity_id
        ), u AS (
          INSERT INTO users (id, org_id, email, name, password_hash, locale)
          SELECT ${userId}::uuid, inv.org_id, inv.email, ${name}, ${hash}, ${userLocale} FROM inv
          RETURNING id, org_id, email
        ), ur AS (
          INSERT INTO user_roles (user_id, role_id, assigned_by)
          SELECT u.id, inv.role_id, ${inv.invited_by}::uuid FROM u, inv
          RETURNING role_id
        ), anchor AS (
          SELECT COALESCE(inv.entity_id, (
            SELECT e.id FROM org_entities e WHERE e.org_id = inv.org_id AND e.parent_id IS NULL ORDER BY e.created_at LIMIT 1
          )) AS entity_id FROM inv
        ), m AS (
          INSERT INTO org_members (org_id, user_id, entity_id, email, name, role)
          SELECT u.org_id, u.id, anchor.entity_id, u.email, ${name}, r.slug
          FROM u JOIN inv ON true JOIN anchor ON anchor.entity_id IS NOT NULL
          JOIN roles r ON r.id = inv.role_id AND r.org_id = u.org_id
          ON CONFLICT (org_id, email, entity_id) DO UPDATE SET user_id = EXCLUDED.user_id, name = EXCLUDED.name, role = EXCLUDED.role
          RETURNING id
        )
        SELECT (SELECT count(*) FROM u)::int AS users, (SELECT count(*) FROM ur)::int AS roles
      `,
      sql`UPDATE invitations SET accepted_user_id = ${userId}::uuid
          WHERE id = ${inv.id} AND status = 'accepted' AND accepted_user_id IS NULL
            AND EXISTS (SELECT 1 FROM users WHERE id = ${userId}::uuid)`,
      // Assignments already addressed to this email now belong to the new user.
      sql`UPDATE question_assignments SET assignee_user_id = ${userId}::uuid
          WHERE org_id = ${inv.org_id} AND lower(assignee_email) = lower(${inv.email}) AND assignee_user_id IS NULL
            AND EXISTS (SELECT 1 FROM users WHERE id = ${userId}::uuid)`,
      sql`
        INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
        SELECT ${inv.org_id}, ${userId}::uuid, 'invitation.accept', 'invitation', ${inv.id},
               ${JSON.stringify({ email: inv.email, role: inv.role_slug, entityId: inv.entity_id, kind: inv.kind, consent: { terms: true, privacy: true, personalInfo: inv.market === 'cn', at: new Date().toISOString() } })}::jsonb, ${clientIp(req)}
        WHERE EXISTS (SELECT 1 FROM users WHERE id = ${userId}::uuid)
      `,
    ]) as unknown as Array<Array<{ users: number; roles: number }>>
    const created = results[0]?.[0]
    if (!created || created.users !== 1) {
      return res.status(410).json({ error: 'Invitation is no longer valid', code: 'expired' })
    }

    const sessionUser = await loadSessionUser(sql, userId)
    if (!sessionUser) return res.status(500).json({ error: 'Could not create the account' })
    const session = await signToken({ sub: userId, org: inv.org_id, email: sessionUser.email, org_region: orgRegion(inv.org_region) })
    return res.status(201).json({ token: session, user: sessionUser })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/users_email_key|duplicate key/i.test(msg)) return res.status(409).json({ error: 'An account already exists for this email', code: 'email_taken' })
    // eslint-disable-next-line no-console
    console.error('[auth/register]', msg)
    return res.status(500).json({ error: 'Could not accept the invitation' })
  }
}
