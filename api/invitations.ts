import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as crypto from 'crypto'
import { z } from 'zod'
import { getDb } from './_db.js'
import { cors, requirePermission } from './_auth.js'
import { checkRoleGrant } from './_grants.js'
import { tenantAuditQuery } from './_operator.js'
import {
  MAX_INVITE_SENDS, deliverInvitation, inviteExpiry, inviteUrl, listInvitations, newInviteToken, roleLabel,
} from './_invitations.js'
import { systemRole } from '../shared/access/index.js'

/**
 * /api/invitations — tenant admins invite people (admin.users).
 *
 *   GET                         → every invitation of the org, with computed status
 *   POST {invitations:[…]}      → create 1–50 invitations (all-or-nothing)
 *   POST ?action=resend&id=     → new token + expiry, re-send (pending / expired only)
 *   POST ?action=revoke&id=     → revoke (pending / expired only)
 *
 * Each invitation carries a role of this org that the caller may grant
 * (shared/access canGrantRole) and an entity scope. Entity-scoped roles must
 * name an entity. Accepting happens at /api/auth/register.
 */
const guid = z.guid()
const inviteRow = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  name: z.string().trim().min(1).max(200),
  roleId: guid,
  entityId: guid.nullable().optional(),
  locale: z.enum(['en', 'zh']).nullable().optional(),
})
const createSchema = z.object({ invitations: z.array(inviteRow).min(1).max(50) })

type RowError = { index: number; email: string; code: string }

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const gate = await requirePermission(req, res, 'admin.users')
  if (!gate) return
  const sql = getDb()
  const orgId = gate.org
  const action = String(req.query.action ?? '')

  try {
    if (req.method === 'GET') {
      return res.status(200).json(await listInvitations(sql, orgId))
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

    const org = (await sql`
      SELECT o.name, o.name_zh, o.status, o.seat_limit, s.market
      FROM organisations o LEFT JOIN org_settings s ON s.org_id = o.id
      WHERE o.id = ${orgId}
    ` as Array<{ name: string; name_zh: string | null; status: string; seat_limit: number | null; market: string | null }>)[0]
    if (!org) return res.status(404).json({ error: 'Organisation not found' })
    const inviter = (await sql`SELECT name FROM users WHERE id = ${gate.sub}` as Array<{ name: string }>)[0]?.name ?? gate.email

    // ── resend / revoke ────────────────────────────────────────────────
    if (action === 'resend' || action === 'revoke') {
      const id = guid.safeParse(req.query.id)
      if (!id.success) return res.status(400).json({ error: 'valid id required' })
      const [inv] = await listInvitations(sql, orgId, { id: id.data })
      if (!inv) return res.status(404).json({ error: 'Invitation not found' })
      if (inv.status === 'accepted' || inv.status === 'revoked') {
        return res.status(409).json({ error: `Invitation is ${inv.status}`, code: `already_${inv.status}` })
      }
      if (action === 'revoke') {
        await sql.transaction([
          sql`UPDATE invitations SET status = 'revoked', revoked_at = now(), revoked_by = ${gate.sub}
              WHERE id = ${inv.id} AND org_id = ${orgId} AND status IN ('pending', 'expired')`,
          tenantAuditQuery(sql, { orgId, userId: gate.sub, action: 'invitation.revoke', resourceType: 'invitation', resourceId: inv.id, details: { email: inv.email }, req }),
        ])
        const [after] = await listInvitations(sql, orgId, { id: inv.id })
        return res.status(200).json({ invitation: after })
      }
      if (inv.sendCount >= MAX_INVITE_SENDS) return res.status(429).json({ error: 'This invitation has been sent too many times', code: 'resend_limit' })
      const { token, hash } = newInviteToken()
      const expiresAt = inviteExpiry()
      await sql.transaction([
        sql`UPDATE invitations SET token_hash = ${hash}, expires_at = ${expiresAt}, status = 'pending',
              send_count = send_count + 1, last_sent_at = now()
            WHERE id = ${inv.id} AND org_id = ${orgId} AND status IN ('pending', 'expired')`,
        tenantAuditQuery(sql, { orgId, userId: gate.sub, action: 'invitation.resend', resourceType: 'invitation', resourceId: inv.id, details: { email: inv.email }, req }),
      ])
      const url = inviteUrl(token)
      const delivery = await deliverInvitation({
        email: inv.email, name: inv.name, locale: inv.locale, market: org.market,
        orgName: org.name, inviterName: inviter, roleName: roleLabel(inv.locale, inv.roleSlug, inv.roleName, systemRole(inv.roleSlug)?.nameZh), url, expiresAt,
      })
      const [after] = await listInvitations(sql, orgId, { id: inv.id })
      return res.status(200).json({ invitation: after, inviteUrl: url, delivered: delivery.delivered })
    }

    // ── create ─────────────────────────────────────────────────────────
    const parsed = createSchema.safeParse(req.body ?? {})
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input', issues: parsed.error.issues })
    const rows = parsed.data.invitations

    const errors: RowError[] = []
    const seen = new Set<string>()
    rows.forEach((r, index) => { if (seen.has(r.email)) errors.push({ index, email: r.email, code: 'duplicate_row' }); seen.add(r.email) })

    // Roles: tenant-owned and grantable by the caller (rank + permission subset).
    const roleIds = [...new Set(rows.map(r => r.roleId))]
    const grant = await checkRoleGrant(sql, gate, roleIds, null)
    if (!grant.ok) return res.status(grant.status).json({ error: grant.error, code: grant.code })
    const roleRows = await sql`SELECT id, slug, name FROM roles WHERE org_id = ${orgId} AND id = ANY(${roleIds}::uuid[])` as Array<{ id: string; slug: string; name: string }>
    const roleById = new Map(roleRows.map(r => [r.id, r]))

    // Entity scope: owned by the org; required for entity-scoped roles.
    const entityIds = [...new Set(rows.map(r => r.entityId).filter((x): x is string => !!x))]
    const ents = entityIds.length
      ? await sql`SELECT id FROM org_entities WHERE org_id = ${orgId} AND id = ANY(${entityIds}::uuid[])` as Array<{ id: string }>
      : []
    const ownedEntities = new Set(ents.map(e => e.id))
    const emails = rows.map(r => r.email)
    const takenUsers = new Set((await sql`SELECT lower(email) AS email FROM users WHERE lower(email) = ANY(${emails}::text[])` as Array<{ email: string }>).map(r => r.email))
    const openInvites = new Set((await sql`
      SELECT lower(email) AS email FROM invitations
      WHERE org_id = ${orgId} AND status = 'pending' AND expires_at > now() AND lower(email) = ANY(${emails}::text[])
    ` as Array<{ email: string }>).map(r => r.email))

    rows.forEach((r, index) => {
      const role = roleById.get(r.roleId)
      if (r.entityId && !ownedEntities.has(r.entityId)) errors.push({ index, email: r.email, code: 'entity_not_found' })
      if (role && systemRole(role.slug)?.dataScope === 'entity' && !r.entityId) errors.push({ index, email: r.email, code: 'scope_required' })
      if (takenUsers.has(r.email)) errors.push({ index, email: r.email, code: 'email_taken' })
      if (openInvites.has(r.email)) errors.push({ index, email: r.email, code: 'already_invited' })
    })

    if (org.seat_limit != null) {
      const used = (await sql`
        SELECT (SELECT count(*) FROM users WHERE org_id = ${orgId} AND is_active = true)
             + (SELECT count(*) FROM invitations WHERE org_id = ${orgId} AND status = 'pending' AND expires_at > now()) AS n
      ` as Array<{ n: string }>)[0]
      if (Number(used?.n ?? 0) + rows.length > org.seat_limit) {
        return res.status(409).json({ error: 'Seat limit reached for this plan', code: 'seat_limit', seatLimit: org.seat_limit })
      }
    }
    if (errors.length) return res.status(422).json({ error: 'Some invitations cannot be sent', code: 'invalid_rows', errors })

    // Expired-but-pending rows for these addresses must not block the partial unique index.
    const prepared = rows.map(r => ({ ...r, id: crypto.randomUUID(), ...newInviteToken(), expiresAt: inviteExpiry() }))
    await sql.transaction([
      sql`UPDATE invitations SET status = 'expired'
          WHERE org_id = ${orgId} AND status = 'pending' AND expires_at <= now() AND lower(email) = ANY(${emails}::text[])`,
      ...prepared.map(p => sql`
        INSERT INTO invitations (id, org_id, email, name, role_id, entity_id, locale, invited_by, token_hash, expires_at, kind)
        VALUES (${p.id}, ${orgId}, ${p.email}, ${p.name}, ${p.roleId}, ${p.entityId ?? null}, ${p.locale ?? null},
                ${gate.sub}, ${p.hash}, ${p.expiresAt}, 'member')
      `),
      ...prepared.map(p => tenantAuditQuery(sql, {
        orgId, userId: gate.sub, action: 'invitation.create', resourceType: 'invitation', resourceId: p.id,
        details: { email: p.email, role: roleById.get(p.roleId)?.slug ?? null, entityId: p.entityId ?? null }, req,
      })),
    ])

    const out = []
    for (const p of prepared) {
      const role = roleById.get(p.roleId)
      const url = inviteUrl(p.token)
      const d = await deliverInvitation({
        email: p.email, name: p.name, locale: p.locale ?? null, market: org.market, orgName: org.name, inviterName: inviter,
        roleName: roleLabel(p.locale ?? (org.market === 'cn' ? 'zh' : 'en'), role?.slug ?? null, role?.name ?? null, systemRole(role?.slug)?.nameZh), url, expiresAt: p.expiresAt,
      })
      out.push({ id: p.id, email: p.email, inviteUrl: url, delivered: d.delivered })
    }
    return res.status(201).json({ invitations: out, emailConfigured: Boolean(process.env.RESEND_API_KEY) })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/uq_invitations_pending_email|duplicate key/i.test(msg)) {
      return res.status(409).json({ error: 'An open invitation already exists for this address', code: 'already_invited' })
    }
    // eslint-disable-next-line no-console
    console.error('[invitations]', msg)
    return res.status(500).json({ error: 'Request failed' })
  }
}
