import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as crypto from 'crypto'
import { z } from 'zod'
import { getDb, isRegionConfigured } from '../_db.js'
import { cors } from '../_auth.js'
import {
  PLATFORM_ORG_ID, activeSupportGrant, platformAuditQuery, requireOperator, tenantAuditQuery, type OperatorContext,
} from '../_operator.js'
import {
  INVITE_TTL_DAYS, deliverInvitation, inviteExpiry, inviteUrl, listInvitations, newInviteToken,
} from '../_invitations.js'
import { systemRoleQueries } from '../_roles.js'
import { computeSetupState, frameworkCatalogue } from '../_setup.js'
import { notify } from '../_notify.js'
import { REGIONS, type Region } from '../../shared/regions.js'
import { orgSlug, validateUscc } from '../../shared/org/identifiers.js'
import { SYSTEM_ROLES } from '../../shared/access/index.js'

/**
 * /api/platform/tenants — the platform console (Nexus staff only, platform.tenants).
 *
 *   GET                         → tenants with plan, region, members, invitations, setup progress, health
 *   GET ?view=meta              → regions configured on this deployment, framework catalogue, plans
 *   GET ?view=audit             → operator audit log (all operators)
 *   GET ?id=                    → one tenant: metadata, first-admin invitations, support grants, its operator audit
 *   GET ?id=&view=support       → read-only configuration snapshot; needs an approved, unexpired support grant
 *   POST                        → provision a tenant (org + roles + group entity + first-admin invite, one transaction)
 *   POST ?id=&action=suspend | reactivate | resend-invite | request-support
 *
 * Operators never receive tenant ESG data (values, evidence, narratives,
 * reports): the list and detail are tenant metadata, and the support snapshot
 * is configuration only.
 */
const guid = z.guid()
const PLANS = ['trial', 'standard', 'enterprise'] as const

const provisionSchema = z.object({
  name: z.string().trim().min(1).max(200),
  nameZh: z.string().trim().max(200).optional().nullable(),
  legalName: z.string().trim().max(300).optional().nullable(),
  legalNameZh: z.string().trim().max(300).optional().nullable(),
  uscc: z.string().trim().max(40).optional().nullable(),
  market: z.enum(['cn', 'global']),
  region: z.enum(REGIONS),
  plan: z.enum(PLANS),
  seatLimit: z.number().int().min(1).max(100_000).optional().nullable(),
  frameworks: z.array(z.string().min(1).max(60)).min(1).max(30),
  admin: z.object({
    name: z.string().trim().min(1).max(200),
    email: z.string().trim().toLowerCase().email().max(320),
    locale: z.enum(['en', 'zh']).optional().nullable(),
  }),
})

/** Configured regions only — an org is never created where its data could not be stored. */
function availableRegions(): Region[] {
  return REGIONS.filter(r => isRegionConfigured(r))
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  const op = await requireOperator(req, res)
  if (!op) return
  const sql = getDb()
  const id = req.query.id === undefined ? null : guid.safeParse(req.query.id)
  if (id && !id.success) return res.status(400).json({ error: 'valid id required' })
  const tenantId = id?.success ? id.data : null
  const view = String(req.query.view ?? '')
  const action = String(req.query.action ?? '')

  try {
    if (req.method === 'GET') {
      if (view === 'meta') {
        return res.status(200).json({ regions: availableRegions(), allRegions: REGIONS, frameworks: await frameworkCatalogue(sql), plans: PLANS, inviteTtlDays: INVITE_TTL_DAYS })
      }
      if (view === 'audit') {
        const rows = await sql`
          SELECT l.id, l.operator_email, l.action, l.target_org_id, o.name AS target_name, l.details, l.created_at
          FROM platform_audit_log l LEFT JOIN organisations o ON o.id = l.target_org_id
          WHERE (${tenantId}::uuid IS NULL OR l.target_org_id = ${tenantId}::uuid)
          ORDER BY l.created_at DESC LIMIT 200
        `
        return res.status(200).json(rows)
      }
      if (!tenantId) return res.status(200).json(await listTenants(sql))

      const tenant = await tenantRow(sql, tenantId)
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' })

      if (view === 'support') {
        const grant = await activeSupportGrant(sql, tenantId, op.sub)
        if (!grant) return res.status(403).json({ error: 'No approved support access for this tenant', code: 'support_access_required' })
        const [setup, entities, members, invitations] = await Promise.all([
          computeSetupState(sql, tenantId),
          sql`SELECT id, parent_id, type, name FROM org_entities WHERE org_id = ${tenantId} ORDER BY created_at`,
          sql`SELECT u.name, u.email, u.is_active, COALESCE(array_agg(r.slug) FILTER (WHERE r.id IS NOT NULL), '{}') AS roles
              FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
              WHERE u.org_id = ${tenantId} GROUP BY u.id ORDER BY u.created_at`,
          listInvitations(sql, tenantId),
        ])
        await sql.transaction([
          platformAuditQuery(sql, { operator: { sub: op.sub, email: op.operatorEmail }, action: 'support.read', targetOrgId: tenantId, details: { grantId: grant.id }, req }),
          tenantAuditQuery(sql, { orgId: tenantId, userId: op.sub, action: 'support.read', resourceType: 'support_access', resourceId: grant.id, details: { operator: op.operatorEmail }, req }),
        ])
        return res.status(200).json({ grant, setup, entities, members, invitations })
      }

      const [setup, invites, grants, audit] = await Promise.all([
        computeSetupState(sql, tenantId),
        sql`SELECT id, email, name, status, expires_at, revoked_at, created_at, accepted_at, send_count
            FROM invitations WHERE org_id = ${tenantId} AND kind = 'first_admin' ORDER BY created_at DESC`,
        sql`SELECT id, operator_email, reason, duration_minutes, status, requested_at, decided_at, expires_at
            FROM support_access_grants WHERE org_id = ${tenantId} ORDER BY requested_at DESC LIMIT 20`,
        sql`SELECT id, operator_email, action, details, created_at FROM platform_audit_log
            WHERE target_org_id = ${tenantId} ORDER BY created_at DESC LIMIT 50`,
      ])
      return res.status(200).json({
        ...tenant,
        setup: setup ? { steps: setup.steps.map(s => ({ key: s.key, done: s.done })), completed: setup.completed, total: setup.total, kickoffAt: setup.kickoffAt } : null,
        adminInvitations: (invites as Array<Record<string, unknown>>).map(i => ({
          ...i,
          status: i.status === 'pending' && new Date(i.expires_at as string) <= new Date() ? 'expired' : i.status,
        })),
        supportGrants: (grants as Array<Record<string, unknown>>).map(g => ({
          ...g,
          active: g.status === 'approved' && g.expires_at != null && new Date(g.expires_at as string) > new Date(),
        })),
        audit,
      })
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    if (!tenantId) return provision(req, res, sql, op)

    const tenant = await tenantRow(sql, tenantId)
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' })
    const opRef = { sub: op.sub, email: op.operatorEmail }

    if (action === 'suspend' || action === 'reactivate') {
      const reason = z.string().trim().min(3).max(500).safeParse((req.body as { reason?: unknown } | undefined)?.reason)
      if (action === 'suspend' && !reason.success) return res.status(400).json({ error: 'A reason is required', code: 'reason_required' })
      const next = action === 'suspend' ? 'suspended' : 'active'
      if (tenant.status === next) return res.status(409).json({ error: `Tenant is already ${next}`, code: 'no_change' })
      const why = reason.success ? reason.data : null
      await sql.transaction([
        action === 'suspend'
          ? sql`UPDATE organisations SET status = 'suspended', suspended_at = now(), suspended_by = ${op.sub}, suspended_reason = ${why} WHERE id = ${tenantId} AND kind = 'tenant'`
          : sql`UPDATE organisations SET status = 'active', suspended_at = NULL, suspended_by = NULL, suspended_reason = NULL WHERE id = ${tenantId} AND kind = 'tenant'`,
        platformAuditQuery(sql, { operator: opRef, action: `tenant.${action}`, targetOrgId: tenantId, details: { reason: why }, req }),
        tenantAuditQuery(sql, { orgId: tenantId, userId: op.sub, action: `tenant.${action === 'suspend' ? 'suspended' : 'reactivated'}`, resourceType: 'organisation', resourceId: tenantId, details: { reason: why, operator: op.operatorEmail }, req }),
      ])
      return res.status(200).json(await tenantRow(sql, tenantId))
    }

    if (action === 'resend-invite') {
      const rows = await sql`
        SELECT id, email, name, locale, status, expires_at FROM invitations
        WHERE org_id = ${tenantId} AND kind = 'first_admin' ORDER BY created_at DESC LIMIT 1
      ` as Array<{ id: string; email: string; name: string | null; locale: string | null; status: string; expires_at: string }>
      const inv = rows[0]
      if (!inv) return res.status(404).json({ error: 'No first-admin invitation', code: 'not_found' })
      if (inv.status === 'accepted' || inv.status === 'revoked') return res.status(409).json({ error: `Invitation is ${inv.status}`, code: `already_${inv.status}` })
      const { token, hash } = newInviteToken()
      const expiresAt = inviteExpiry()
      await sql.transaction([
        sql`UPDATE invitations SET token_hash = ${hash}, expires_at = ${expiresAt}, status = 'pending', send_count = send_count + 1, last_sent_at = now()
            WHERE id = ${inv.id} AND status IN ('pending', 'expired')`,
        platformAuditQuery(sql, { operator: opRef, action: 'tenant.resend_admin_invite', targetOrgId: tenantId, details: { email: inv.email }, req }),
        tenantAuditQuery(sql, { orgId: tenantId, userId: op.sub, action: 'invitation.resend', resourceType: 'invitation', resourceId: inv.id, details: { email: inv.email, operator: op.operatorEmail }, req }),
      ])
      const url = inviteUrl(token)
      const d = await deliverInvitation({
        email: inv.email, name: inv.name, locale: inv.locale, market: tenant.market, orgName: tenant.name,
        inviterName: 'Nexus', roleName: inv.locale === 'zh' ? SYSTEM_ROLES.platform_admin.nameZh : SYSTEM_ROLES.platform_admin.name, url, expiresAt,
      })
      return res.status(200).json({ email: inv.email, inviteUrl: url, expiresAt, delivered: d.delivered })
    }

    if (action === 'request-support') {
      const body = z.object({ reason: z.string().trim().min(5).max(500), minutes: z.number().int().min(15).max(240) }).safeParse(req.body ?? {})
      if (!body.success) return res.status(400).json({ error: 'Invalid input', issues: body.error.issues })
      if (tenant.status !== 'active') return res.status(409).json({ error: 'Tenant is suspended', code: 'tenant_suspended' })
      const grantId = crypto.randomUUID()
      try {
        await sql.transaction([
          sql`INSERT INTO support_access_grants (id, org_id, operator_user_id, operator_email, reason, duration_minutes)
              VALUES (${grantId}, ${tenantId}, ${op.sub}, ${op.operatorEmail}, ${body.data.reason}, ${body.data.minutes})`,
          platformAuditQuery(sql, { operator: opRef, action: 'support.request', targetOrgId: tenantId, details: { grantId, minutes: body.data.minutes, reason: body.data.reason }, req }),
          tenantAuditQuery(sql, { orgId: tenantId, userId: op.sub, action: 'support.request', resourceType: 'support_access', resourceId: grantId, details: { operator: op.operatorEmail, minutes: body.data.minutes, reason: body.data.reason }, req }),
        ])
      } catch (e) {
        if (/uq_support_access_open|duplicate key/i.test(e instanceof Error ? e.message : '')) {
          return res.status(409).json({ error: 'A request is already waiting for the tenant', code: 'already_requested' })
        }
        throw e
      }
      const admins = await sql`
        SELECT DISTINCT u.id, u.email FROM users u
        JOIN user_roles ur ON ur.user_id = u.id JOIN role_permissions rp ON rp.role_id = ur.role_id
        JOIN permissions p ON p.id = rp.permission_id
        WHERE u.org_id = ${tenantId} AND u.is_active = true AND p.resource = 'admin' AND p.action = 'org'
      ` as Array<{ id: string; email: string }>
      for (const a of admins) {
        await notify({
          orgId: tenantId, userId: a.id, toEmail: a.email, kind: 'support_request',
          subject: 'Nexus support has requested access',
          message: { key: 'notify.support_request', params: { operator: op.operatorEmail, minutes: body.data.minutes, reason: body.data.reason } },
          route: '/admin/users#support',
        }).catch(() => { /* in-app row best-effort */ })
      }
      return res.status(201).json({ id: grantId, status: 'pending' })
    }

    return res.status(400).json({ error: `Unknown action: ${action}` })
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[platform/tenants]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Request failed' })
  }
}

interface TenantRow {
  id: string; name: string; nameZh: string | null; legalName: string | null; legalNameZh: string | null
  slug: string; status: string; plan: string; region: string; market: 'cn' | 'global'; residency: string | null
  seatLimit: number | null; uscc: string | null; licensedFrameworks: string[] | null
  createdAt: string; provisionedAt: string | null; suspendedAt: string | null; suspendedReason: string | null
  members: number; admins: number; pendingInvites: number; expiredInvites: number
  lastActivity: string | null; kickoffAt: string | null
}

async function tenantRows(sql: ReturnType<typeof getDb>, tenantId: string | null): Promise<TenantRow[]> {
  const rows = await sql`
    SELECT o.id, o.name, o.name_zh, o.legal_name, o.legal_name_zh, o.slug, o.status, o.plan, o.region, o.seat_limit, o.uscc,
           o.licensed_frameworks, o.created_at, o.provisioned_at, o.suspended_at, o.suspended_reason,
           s.market, s.data_residency_region, st.kickoff_at,
           (SELECT count(*) FROM users u WHERE u.org_id = o.id AND u.is_active = true)::int AS members,
           (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
             WHERE u.org_id = o.id AND u.is_active = true AND r.slug = 'platform_admin')::int AS admins,
           (SELECT count(*) FROM invitations i WHERE i.org_id = o.id AND i.status = 'pending' AND i.expires_at > now())::int AS pending_invites,
           (SELECT count(*) FROM invitations i WHERE i.org_id = o.id AND (i.status = 'expired' OR (i.status = 'pending' AND i.expires_at <= now())))::int AS expired_invites,
           (SELECT max(a.created_at) FROM audit_log a WHERE a.org_id = o.id) AS last_activity
    FROM organisations o
    LEFT JOIN org_settings s ON s.org_id = o.id
    LEFT JOIN org_setup_state st ON st.org_id = o.id
    WHERE o.kind = 'tenant' AND o.id <> ${PLATFORM_ORG_ID} AND (${tenantId}::uuid IS NULL OR o.id = ${tenantId}::uuid)
    ORDER BY o.created_at DESC
    LIMIT 500
  ` as Array<Record<string, unknown>>
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null)
  return rows.map(r => ({
    id: String(r.id), name: String(r.name), nameZh: (r.name_zh as string | null) ?? null,
    legalName: (r.legal_name as string | null) ?? null, legalNameZh: (r.legal_name_zh as string | null) ?? null,
    slug: String(r.slug), status: String(r.status), plan: String(r.plan), region: String(r.region ?? 'us'),
    market: r.market === 'cn' ? 'cn' : 'global', residency: (r.data_residency_region as string | null) ?? null,
    seatLimit: (r.seat_limit as number | null) ?? null, uscc: (r.uscc as string | null) ?? null,
    licensedFrameworks: (r.licensed_frameworks as string[] | null) ?? null,
    createdAt: iso(r.created_at)!, provisionedAt: iso(r.provisioned_at), suspendedAt: iso(r.suspended_at),
    suspendedReason: (r.suspended_reason as string | null) ?? null,
    members: Number(r.members), admins: Number(r.admins), pendingInvites: Number(r.pending_invites), expiredInvites: Number(r.expired_invites),
    lastActivity: iso(r.last_activity), kickoffAt: iso(r.kickoff_at),
  }))
}

async function tenantRow(sql: ReturnType<typeof getDb>, id: string): Promise<TenantRow | null> {
  return (await tenantRows(sql, id))[0] ?? null
}

/** Health flags an operator acts on (explained in the console). */
function healthOf(t: TenantRow, setupCompleted: number): string[] {
  const flags: string[] = []
  if (t.status === 'suspended') return ['suspended']
  if (t.admins === 0) flags.push('no_active_admin')
  if (t.expiredInvites > 0) flags.push('invites_expired')
  const since = t.provisionedAt ?? t.createdAt
  if (!t.kickoffAt && Date.now() - new Date(since).getTime() > 7 * 24 * 3600 * 1000 && setupCompleted < 7) flags.push('setup_stalled')
  return flags
}

async function listTenants(sql: ReturnType<typeof getDb>) {
  const rows = await tenantRows(sql, null)
  const out = []
  for (const t of rows) {
    const s = await computeSetupState(sql, t.id)
    const completed = s?.completed ?? 0
    out.push({ ...t, setup: { completed, total: s?.total ?? 7, kickedOff: Boolean(s?.kickoffAt) }, health: healthOf(t, completed) })
  }
  return out
}

async function provision(req: VercelRequest, res: VercelResponse, sql: ReturnType<typeof getDb>, op: OperatorContext) {
  const parsed = provisionSchema.safeParse(req.body ?? {})
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', issues: parsed.error.issues })
  const p = parsed.data
  if (!isRegionConfigured(p.region)) {
    return res.status(400).json({ error: `Region '${p.region}' is not available on this deployment.`, code: 'region_unavailable' })
  }
  let uscc: string | null = null
  if (p.uscc) {
    const v = validateUscc(p.uscc)
    if (!v.ok) return res.status(422).json({ error: 'Invalid unified social credit code', code: 'invalid_fields', fields: { uscc: v.error } })
    uscc = v.value
    const dup = await sql`SELECT 1 FROM organisations WHERE uscc = ${uscc}` as unknown[]
    if (dup.length) return res.status(409).json({ error: 'An organisation with this credit code already exists', code: 'uscc_taken', fields: { uscc: 'taken' } })
  }
  const catalogue = new Set(await frameworkCatalogue(sql))
  const frameworks = [...new Set(p.frameworks)]
  const unknown = frameworks.filter(f => !catalogue.has(f))
  if (unknown.length) return res.status(400).json({ error: 'Unknown framework', code: 'unknown_framework', frameworks: unknown })
  const taken = await sql`SELECT 1 FROM users WHERE lower(email) = ${p.admin.email}` as unknown[]
  if (taken.length) return res.status(409).json({ error: 'An account already exists for this email', code: 'email_taken', fields: { adminEmail: 'taken' } })

  const orgId = crypto.randomUUID()
  const rootId = crypto.randomUUID()
  const inviteId = crypto.randomUUID()
  const slug = `${orgSlug(p.name)}-${crypto.randomBytes(3).toString('hex')}`
  const { token, hash } = newInviteToken()
  const expiresAt = inviteExpiry()
  const locale = p.admin.locale ?? (p.market === 'cn' ? 'zh' : 'en')
  const rootName = p.market === 'cn' ? (p.legalNameZh || p.nameZh || p.legalName || p.name) : (p.legalName || p.name)
  const opRef = { sub: op.sub, email: op.operatorEmail }

  await sql.transaction([
    sql`
      INSERT INTO organisations (id, name, name_zh, legal_name, legal_name_zh, slug, region, kind, status, plan, seat_limit,
                                 licensed_frameworks, uscc, country, provisioned_by, provisioned_at)
      VALUES (${orgId}, ${p.name}, ${p.nameZh || null}, ${p.legalName || null}, ${p.legalNameZh || null}, ${slug}, ${p.region},
              'tenant', 'active', ${p.plan}, ${p.seatLimit ?? null}, ${frameworks}::text[], ${uscc},
              ${p.market === 'cn' ? 'CN' : null}, ${op.sub}, now())
    `,
    // Mainland tenants start with AI off (generative-AI filing) — README §8.
    sql`INSERT INTO org_settings (org_id, market, data_residency_region, ai_enabled, updated_by)
        VALUES (${orgId}, ${p.market}, ${p.region}, ${p.market !== 'cn'}, ${op.operatorEmail})`,
    ...systemRoleQueries(sql, orgId),
    sql`INSERT INTO org_entities (id, org_id, parent_id, type, name) VALUES (${rootId}, ${orgId}, NULL, 'group', ${rootName})`,
    sql`INSERT INTO org_setup_state (org_id) VALUES (${orgId})`,
    sql`
      INSERT INTO invitations (id, org_id, email, name, role_id, entity_id, locale, invited_by, token_hash, expires_at, kind)
      SELECT ${inviteId}, ${orgId}, ${p.admin.email}, ${p.admin.name}, r.id, ${rootId}, ${locale}, ${op.sub}, ${hash}, ${expiresAt}, 'first_admin'
      FROM roles r WHERE r.org_id = ${orgId} AND r.slug = 'platform_admin'
    `,
    platformAuditQuery(sql, {
      operator: opRef, action: 'tenant.provision', targetOrgId: orgId,
      details: { name: p.name, market: p.market, region: p.region, plan: p.plan, seatLimit: p.seatLimit ?? null, frameworks, adminEmail: p.admin.email }, req,
    }),
    tenantAuditQuery(sql, {
      orgId, userId: op.sub, action: 'tenant.provisioned', resourceType: 'organisation', resourceId: orgId,
      details: { operator: op.operatorEmail, plan: p.plan, region: p.region, adminEmail: p.admin.email }, req,
    }),
  ])

  const url = inviteUrl(token)
  const d = await deliverInvitation({
    email: p.admin.email, name: p.admin.name, locale, market: p.market, orgName: p.market === 'cn' ? (p.nameZh || p.name) : p.name,
    inviterName: 'Nexus', roleName: locale === 'zh' ? SYSTEM_ROLES.platform_admin.nameZh : SYSTEM_ROLES.platform_admin.name, url, expiresAt,
  })
  const tenant = await tenantRow(sql, orgId)
  return res.status(201).json({ tenant, invitation: { id: inviteId, email: p.admin.email, inviteUrl: url, expiresAt, delivered: d.delivered } })
}
