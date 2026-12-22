/**
 * Invitation acceptance queries (control-plane database), used by
 * /api/auth/register. Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'
import { hashInviteToken } from './tokens.js'

export interface InviteRow {
  id: string
  org_id: string
  email: string
  name: string | null
  status: string
  expires_at: string
  revoked_at: string | null
  role_id: string | null
  role_slug: string | null
  role_name: string | null
  entity_id: string | null
  entity_name: string | null
  locale: string | null
  invited_by: string | null
  kind: string
  org_name: string
  org_name_zh: string | null
  org_status: string
  org_region: string | null
  market: string | null
}

/** The invitation behind a raw invitation token, with its organisation, role and entity. */
export async function findInvitationByToken(sql: Sql, token: string): Promise<InviteRow | null> {
  const rows = (await sql`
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
  `) as InviteRow[]
  return rows.at(0) ?? null
}

/** True when any user already has this address (case-insensitive). */
export async function emailHasUser(sql: Sql, email: string): Promise<boolean> {
  const rows = (await sql`SELECT 1 FROM users WHERE lower(email) = lower(${email})`) as unknown[]
  return rows.length > 0
}

export interface AcceptInvitation {
  invitation: InviteRow
  userId: string
  name: string
  passwordHash: string
  locale: string | null
  /** Audit `details` of the invitation.accept row. */
  auditDetails: Record<string, unknown>
  ip: string | null
}

/**
 * Accept an invitation in ONE transaction: the invitation flips to accepted
 * only if it is still pending and unexpired, and the user / role / membership
 * rows are created from it — a concurrent second accept inserts nothing.
 * Assignments already addressed to the email move to the new user; the
 * accept is audited. Returns the number of users created (1, or 0 when the
 * invitation was no longer pending). A duplicate address raises 23505.
 */
export async function acceptInvitation(sql: Sql, a: AcceptInvitation): Promise<number> {
  const inv = a.invitation
  const userId = a.userId
  const results = (await sql.transaction([
    sql`
      WITH inv AS (
        UPDATE invitations SET status = 'accepted', accepted_at = now()
        WHERE id = ${inv.id} AND status = 'pending' AND revoked_at IS NULL AND expires_at > now()
        RETURNING org_id, lower(email) AS email, role_id, entity_id
      ), u AS (
        INSERT INTO users (id, org_id, email, name, password_hash, locale)
        SELECT ${userId}::uuid, inv.org_id, inv.email, ${a.name}, ${a.passwordHash}, ${a.locale} FROM inv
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
        SELECT u.org_id, u.id, anchor.entity_id, u.email, ${a.name}, r.slug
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
             ${JSON.stringify(a.auditDetails)}::jsonb, ${a.ip}
      WHERE EXISTS (SELECT 1 FROM users WHERE id = ${userId}::uuid)
    `,
  ])) as unknown as Array<Array<{ users: number; roles: number }>>
  return results.at(0)?.at(0)?.users ?? 0
}
