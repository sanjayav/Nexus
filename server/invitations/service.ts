/**
 * Tenant invitations (api/invitations.ts): create 1–50 at once (all or
 * nothing), resend with a fresh token, revoke. Each invitation carries a role
 * of this organisation the caller may grant (server/access/grants.ts) and, for
 * entity-scoped roles, an entity. Acceptance happens at /api/auth/register.
 */
import * as crypto from 'node:crypto'
import type { VercelRequest } from '@vercel/node'
import type { Sql } from '../platform/db.js'
import type { Principal } from '../auth/principal.js'
import { AppError, httpError, isPgError } from '../http/errors.js'
import { emailConfigured } from '../notify/email.js'
import { assertGrant, checkRoleGrant } from '../access/grants.js'
import { tenantAuditQuery } from '../tenancy/operator.js'
import {
  MAX_INVITE_SENDS,
  deliverInvitation,
  inviteExpiry,
  inviteUrl,
  listInvitations,
  newInviteToken,
  roleLabel,
  type InvitationView,
} from './tokens.js'
import { systemRole } from '../../shared/access/index.js'
import { orgDisplayName } from '../../shared/org/displayName.js'

export interface InviteInput {
  email: string
  name: string
  roleId: string
  entityId?: string | null
  locale?: 'en' | 'zh' | null
}

export interface RowError {
  index: number
  email: string
  code: string
}

interface Actor {
  principal: Principal
  req: VercelRequest
}

interface OrgRow {
  name: string
  name_zh: string | null
  status: string
  seat_limit: number | null
  market: string | null
}

async function orgAndInviter(sql: Sql, p: Principal): Promise<{ org: OrgRow; inviter: string }> {
  const org = (
    (await sql`
    SELECT o.name, o.name_zh, o.status, o.seat_limit, s.market
    FROM organisations o LEFT JOIN org_settings s ON s.org_id = o.id
    WHERE o.id = ${p.org}
  `) as OrgRow[]
  )[0]
  if (!org) throw httpError.notFound('org_not_found')
  const inviter =
    ((await sql`SELECT name FROM users WHERE id = ${p.sub}`) as Array<{ name: string }>)[0]?.name ?? p.email
  return { org, inviter }
}

async function openInvitation(sql: Sql, orgId: string, id: string): Promise<InvitationView> {
  const [inv] = await listInvitations(sql, orgId, { id })
  if (!inv) throw httpError.notFound('invitation_not_found')
  if (inv.status === 'accepted' || inv.status === 'revoked') throw httpError.conflict(`already_${inv.status}`)
  return inv
}

export async function revokeInvitation(
  sql: Sql,
  a: Actor,
  id: string,
): Promise<{ invitation: InvitationView | undefined }> {
  const p = a.principal
  const inv = await openInvitation(sql, p.org, id)
  await sql.transaction([
    sql`UPDATE invitations SET status = 'revoked', revoked_at = now(), revoked_by = ${p.sub}
        WHERE id = ${inv.id} AND org_id = ${p.org} AND status IN ('pending', 'expired')`,
    tenantAuditQuery(sql, {
      orgId: p.org,
      userId: p.sub,
      action: 'invitation.revoke',
      resourceType: 'invitation',
      resourceId: inv.id,
      details: { email: inv.email },
      req: a.req,
    }),
  ])
  const [after] = await listInvitations(sql, p.org, { id: inv.id })
  return { invitation: after }
}

export async function resendInvitation(sql: Sql, a: Actor, id: string) {
  const p = a.principal
  const { org, inviter } = await orgAndInviter(sql, p)
  const inv = await openInvitation(sql, p.org, id)
  if (inv.sendCount >= MAX_INVITE_SENDS) throw new AppError(429, 'resend_limit')
  const { token, hash } = newInviteToken()
  const expiresAt = inviteExpiry()
  await sql.transaction([
    sql`UPDATE invitations SET token_hash = ${hash}, expires_at = ${expiresAt}, status = 'pending',
          send_count = send_count + 1, last_sent_at = now()
        WHERE id = ${inv.id} AND org_id = ${p.org} AND status IN ('pending', 'expired')`,
    tenantAuditQuery(sql, {
      orgId: p.org,
      userId: p.sub,
      action: 'invitation.resend',
      resourceType: 'invitation',
      resourceId: inv.id,
      details: { email: inv.email },
      req: a.req,
    }),
  ])
  const url = inviteUrl(token)
  const delivery = await deliverInvitation({
    email: inv.email,
    name: inv.name,
    locale: inv.locale,
    market: org.market,
    orgName: orgDisplayName(org, inv.locale ?? (org.market === 'cn' ? 'zh' : 'en')),
    inviterName: inviter,
    roleName: roleLabel(inv.locale, inv.roleSlug, inv.roleName, systemRole(inv.roleSlug)?.nameZh),
    url,
    expiresAt,
  })
  const [after] = await listInvitations(sql, p.org, { id: inv.id })
  return { invitation: after, inviteUrl: url, delivered: delivery.delivered }
}

export async function createInvitations(sql: Sql, a: Actor, rows: InviteInput[]) {
  const p = a.principal
  const orgId = p.org
  const { org, inviter } = await orgAndInviter(sql, p)

  const errors: RowError[] = []
  const seen = new Set<string>()
  rows.forEach((r, index) => {
    if (seen.has(r.email)) errors.push({ index, email: r.email, code: 'duplicate_row' })
    seen.add(r.email)
  })

  // Roles: tenant-owned and grantable by the caller (rank + permission subset).
  const roleIds = [...new Set(rows.map((r) => r.roleId))]
  assertGrant(await checkRoleGrant(sql, p, roleIds, null))
  const roleRows =
    (await sql`SELECT id, slug, name FROM roles WHERE org_id = ${orgId} AND id = ANY(${roleIds}::uuid[])`) as Array<{
      id: string
      slug: string
      name: string
    }>
  const roleById = new Map(roleRows.map((r) => [r.id, r]))

  // Entity scope: owned by the org; required for entity-scoped roles.
  const entityIds = [...new Set(rows.map((r) => r.entityId).filter((x): x is string => !!x))]
  const ents = entityIds.length
    ? ((await sql`SELECT id FROM org_entities WHERE org_id = ${orgId} AND id = ANY(${entityIds}::uuid[])`) as Array<{
        id: string
      }>)
    : []
  const ownedEntities = new Set(ents.map((e) => e.id))
  const emails = rows.map((r) => r.email)
  const takenUsers = new Set(
    (
      (await sql`SELECT lower(email) AS email FROM users WHERE lower(email) = ANY(${emails}::text[])`) as Array<{
        email: string
      }>
    ).map((r) => r.email),
  )
  const openInvites = new Set(
    (
      (await sql`
    SELECT lower(email) AS email FROM invitations
    WHERE org_id = ${orgId} AND status = 'pending' AND expires_at > now() AND lower(email) = ANY(${emails}::text[])
  `) as Array<{ email: string }>
    ).map((r) => r.email),
  )

  rows.forEach((r, index) => {
    const role = roleById.get(r.roleId)
    if (r.entityId && !ownedEntities.has(r.entityId)) errors.push({ index, email: r.email, code: 'entity_not_found' })
    if (role && systemRole(role.slug)?.dataScope === 'entity' && !r.entityId)
      errors.push({ index, email: r.email, code: 'scope_required' })
    if (takenUsers.has(r.email)) errors.push({ index, email: r.email, code: 'email_taken' })
    if (openInvites.has(r.email)) errors.push({ index, email: r.email, code: 'already_invited' })
  })

  if (org.seat_limit != null) {
    const used = (
      (await sql`
      SELECT (SELECT count(*) FROM users WHERE org_id = ${orgId} AND is_active = true)
           + (SELECT count(*) FROM invitations WHERE org_id = ${orgId} AND status = 'pending' AND expires_at > now()) AS n
    `) as Array<{ n: string }>
    )[0]
    if (Number(used?.n ?? 0) + rows.length > org.seat_limit) {
      throw httpError.conflict('seat_limit', { details: { seatLimit: org.seat_limit } })
    }
  }
  if (errors.length) throw httpError.unprocessable('invalid_rows', { details: { errors } })

  // Expired-but-pending rows for these addresses must not block the partial unique index.
  const prepared = rows.map((r) => ({ ...r, id: crypto.randomUUID(), ...newInviteToken(), expiresAt: inviteExpiry() }))
  try {
    await sql.transaction([
      sql`UPDATE invitations SET status = 'expired'
          WHERE org_id = ${orgId} AND status = 'pending' AND expires_at <= now() AND lower(email) = ANY(${emails}::text[])`,
      ...prepared.map(
        (x) => sql`
        INSERT INTO invitations (id, org_id, email, name, role_id, entity_id, locale, invited_by, token_hash, expires_at, kind)
        VALUES (${x.id}, ${orgId}, ${x.email}, ${x.name}, ${x.roleId}, ${x.entityId ?? null}, ${x.locale ?? null},
                ${p.sub}, ${x.hash}, ${x.expiresAt}, 'member')
      `,
      ),
      ...prepared.map((x) =>
        tenantAuditQuery(sql, {
          orgId,
          userId: p.sub,
          action: 'invitation.create',
          resourceType: 'invitation',
          resourceId: x.id,
          details: { email: x.email, role: roleById.get(x.roleId)?.slug ?? null, entityId: x.entityId ?? null },
          req: a.req,
        }),
      ),
    ])
  } catch (err) {
    // A concurrent invite for the same address won the partial unique index.
    if (isPgError(err) && err.code === '23505') throw httpError.conflict('already_invited')
    throw err
  }

  const out: Array<{ id: string; email: string; inviteUrl: string; delivered: boolean }> = []
  for (const x of prepared) {
    const role = roleById.get(x.roleId)
    const url = inviteUrl(x.token)
    const d = await deliverInvitation({
      email: x.email,
      name: x.name,
      locale: x.locale ?? null,
      market: org.market,
      orgName: orgDisplayName(org, x.locale ?? (org.market === 'cn' ? 'zh' : 'en')),
      inviterName: inviter,
      roleName: roleLabel(
        x.locale ?? (org.market === 'cn' ? 'zh' : 'en'),
        role?.slug ?? null,
        role?.name ?? null,
        systemRole(role?.slug)?.nameZh,
      ),
      url,
      expiresAt: x.expiresAt,
    })
    out.push({ id: x.id, email: x.email, inviteUrl: url, delivered: d.delivered })
  }
  return { invitations: out, emailConfigured: emailConfigured() }
}
