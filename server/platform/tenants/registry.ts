/**
 * /api/platform/tenants — the platform console (Nexus staff; the kernel's
 * `auth: 'operator'` checks platform.tenants, the platform organisation and TOTP).
 *
 *   GET                         list   tenants with plan, region, members, invitations, setup progress, health
 *   GET ?view=meta              meta   regions configured on this deployment, framework catalogue, plans
 *   GET ?view=audit[&id=]       audit  operator audit log (all operators, or one tenant)
 *   GET ?id=                    detail one tenant: metadata, first-admin invitations, support grants, its operator audit
 *   GET ?id=&view=support       support read-only configuration snapshot; needs an approved, unexpired support grant
 *   POST                        provision a tenant (org + roles + group entity + first-admin invite, one transaction)
 *   POST ?id=&action=suspend | reactivate | resend-invite | request-support
 *   POST ?id=&action=extend-trial {days, reason?}
 *   POST ?id=&action=convert-to-full {plan, seats?, reason?}
 *
 * Operators never receive tenant ESG data: the list and detail are tenant
 * metadata, and the support snapshot is configuration only. Every write is
 * audited on both sides (platform_audit_log and the tenant's audit_log) in the
 * same transaction; audit IPs are ctx.ip.
 */
import * as crypto from 'node:crypto'
import { z } from 'zod'
import { defineAction, type Registry } from '../../http/registry.js'
import type { OperatorContext } from '../../http/context.js'
import { AppError, httpError, isPgError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { configuredRegions, isRegionConfigured, primaryRegion } from '../db.js'
import { activeSupportGrant, platformAuditQuery, tenantAuditQuery } from '../../tenancy/operator.js'
import {
  INVITE_TTL_DAYS,
  deliverInvitation,
  inviteExpiry,
  inviteUrl,
  listInvitations,
  newInviteToken,
} from '../../invitations/tokens.js'
import { tenantCreationQueries } from '../../tenancy/provision.js'
import { computeSetupState, frameworkCatalogue } from '../../setup/state.js'
import { notify } from '../../notify/notify.js'
import { announceFullPlatformActive, convertToFullPlatform } from '../../tenancy/fullPlatform.js'
import { log } from '../../http/log.js'
import { REGIONS } from '../../../shared/regions.js'
import { validateUscc } from '../../../shared/org/identifiers.js'
import { orgDisplayName } from '../../../shared/org/displayName.js'
import { SYSTEM_ROLES } from '../../../shared/access/index.js'
import { PAID_PLANS, PLANS, TRIAL_EXTENSION_MAX_DAYS } from '../../../shared/subscription.js'
import { tenantRow, listTenants, type TenantRow } from './queries.js'

const PERMISSION = 'platform.tenants'
const first = (v: unknown): unknown => (Array.isArray(v) ? (v as unknown[])[0] : v)
const qId = z.preprocess(first, z.guid())
const tenantId = { id: qId }
/** Each schema pins its own name, so an input cannot be replayed into another entry. */
const view = <N extends string>(name: N) => z.preprocess(first, z.literal(name))

// ─── Schemas ────────────────────────────────────────────────────────────

export const tenantViewQueries = {
  list: z.object({ view: view('list') }),
  meta: z.object({ view: view('meta') }),
  audit: z.object({ view: view('audit'), id: qId.optional() }),
  detail: z.object({ view: view('detail'), ...tenantId }),
  support: z.object({ view: view('support'), ...tenantId }),
} as const

export const tenantActionBodies = {
  provision: z.object({
    action: z.literal('provision'),
    name: z.string().trim().min(1).max(200),
    nameZh: z.string().trim().max(200).optional().nullable(),
    legalName: z.string().trim().max(300).optional().nullable(),
    legalNameZh: z.string().trim().max(300).optional().nullable(),
    uscc: z.string().trim().max(40).optional().nullable(),
    market: z.enum(['cn', 'global']),
    /** Defaults to the deployment's primary region. */
    region: z.enum(REGIONS).optional(),
    plan: z.enum(PLANS),
    seatLimit: z.number().int().min(1).max(100_000).optional().nullable(),
    frameworks: z.array(z.string().min(1).max(60)).min(1).max(30),
    admin: z.object({
      name: z.string().trim().min(1).max(200),
      email: z.string().trim().toLowerCase().pipe(z.email().max(320)),
      locale: z.enum(['en', 'zh']).optional().nullable(),
    }),
  }),
  suspend: z.object({
    action: z.literal('suspend'),
    ...tenantId,
    reason: z.string().trim().min(3).max(500).optional(),
  }),
  reactivate: z.object({ action: z.literal('reactivate'), ...tenantId, reason: z.string().trim().max(500).optional() }),
  'resend-invite': z.object({ action: z.literal('resend-invite'), ...tenantId }),
  'extend-trial': z.object({
    action: z.literal('extend-trial'),
    ...tenantId,
    days: z.number().int().min(1).max(TRIAL_EXTENSION_MAX_DAYS),
    reason: z.string().trim().max(500).optional(),
  }),
  'request-support': z.object({
    action: z.literal('request-support'),
    ...tenantId,
    reason: z.string().trim().min(5).max(500),
    minutes: z.number().int().min(15).max(240),
  }),
  'convert-to-full': z.object({
    action: z.literal('convert-to-full'),
    ...tenantId,
    plan: z.enum(PAID_PLANS),
    seats: z.number().int().min(1).max(100_000).optional(),
    reason: z.string().trim().max(500).optional(),
  }),
} as const

// ─── Helpers ────────────────────────────────────────────────────────────

const operatorOf = (ctx: OperatorContext) => ({ sub: ctx.principal.sub, email: ctx.operatorEmail })

async function requireTenant(ctx: OperatorContext, id: string): Promise<TenantRow> {
  const t = await tenantRow(ctx.db, id)
  if (!t) throw httpError.notFound()
  return t
}

async function setStatus(
  ctx: OperatorContext,
  id: string,
  action: 'suspend' | 'reactivate',
  reason: string | undefined,
) {
  const tenant = await requireTenant(ctx, id)
  if (action === 'suspend' && !reason) throw httpError.badRequest('reason_required')
  const next = action === 'suspend' ? 'suspended' : 'active'
  if (tenant.status === next) throw httpError.conflict('no_change', { details: { status: next } })
  const why = reason || null
  const sql = ctx.db
  await sql.transaction([
    action === 'suspend'
      ? sql`UPDATE organisations SET status = 'suspended', suspended_at = now(), suspended_by = ${ctx.principal.sub}, suspended_reason = ${why} WHERE id = ${id} AND kind = 'tenant'`
      : sql`UPDATE organisations SET status = 'active', suspended_at = NULL, suspended_by = NULL, suspended_reason = NULL WHERE id = ${id} AND kind = 'tenant'`,
    platformAuditQuery(sql, {
      operator: operatorOf(ctx),
      action: `tenant.${action}`,
      targetOrgId: id,
      details: { reason: why },
      ip: ctx.ip,
    }),
    tenantAuditQuery(sql, {
      orgId: id,
      userId: ctx.principal.sub,
      action: `tenant.${action === 'suspend' ? 'suspended' : 'reactivated'}`,
      resourceType: 'organisation',
      resourceId: id,
      details: { reason: why, operator: ctx.operatorEmail },
      ip: ctx.ip,
    }),
  ])
  return tenantRow(sql, id)
}

async function provision(ctx: OperatorContext, input: z.output<typeof tenantActionBodies.provision>) {
  const sql = ctx.db
  const p = { ...input, region: input.region ?? primaryRegion() }
  if (!isRegionConfigured(p.region)) throw httpError.badRequest('region_unavailable', { details: { region: p.region } })
  let uscc: string | null = null
  if (p.uscc) {
    const v = validateUscc(p.uscc)
    if (!v.ok) throw httpError.unprocessable('invalid_fields', { details: { fields: { uscc: v.error } } })
    uscc = v.value
    const dup = await sql`SELECT 1 FROM organisations WHERE uscc = ${uscc}`
    if (dup.length) throw httpError.conflict('uscc_taken', { details: { fields: { uscc: 'taken' } } })
  }
  const catalogue = new Set(await frameworkCatalogue(sql))
  const frameworks = [...new Set(p.frameworks)]
  const unknown = frameworks.filter((f) => !catalogue.has(f))
  if (unknown.length) throw httpError.badRequest('unknown_framework', { details: { frameworks: unknown } })
  const taken = await sql`SELECT 1 FROM users WHERE lower(email) = ${p.admin.email}`
  if (taken.length) throw httpError.conflict('email_taken', { details: { fields: { adminEmail: 'taken' } } })

  const orgId = crypto.randomUUID()
  const rootId = crypto.randomUUID()
  const inviteId = crypto.randomUUID()
  const { token, hash } = newInviteToken()
  const expiresAt = inviteExpiry()
  const locale = p.admin.locale ?? (p.market === 'cn' ? 'zh' : 'en')
  const opSub = ctx.principal.sub

  await sql.transaction([
    ...tenantCreationQueries(sql, {
      orgId,
      rootEntityId: rootId,
      name: p.name,
      nameZh: p.nameZh,
      legalName: p.legalName,
      legalNameZh: p.legalNameZh,
      uscc,
      market: p.market,
      region: p.region,
      plan: p.plan,
      seatLimit: p.seatLimit ?? null,
      frameworks,
      provisionedBy: opSub,
      settingsUpdatedBy: ctx.operatorEmail,
      signupSource: 'operator',
    }),
    sql`
      INSERT INTO invitations (id, org_id, email, name, role_id, entity_id, locale, invited_by, token_hash, expires_at, kind)
      SELECT ${inviteId}, ${orgId}, ${p.admin.email}, ${p.admin.name}, r.id, ${rootId}, ${locale}, ${opSub}, ${hash}, ${expiresAt}, 'first_admin'
      FROM roles r WHERE r.org_id = ${orgId} AND r.slug = 'platform_admin'
    `,
    platformAuditQuery(sql, {
      operator: operatorOf(ctx),
      action: 'tenant.provision',
      targetOrgId: orgId,
      ip: ctx.ip,
      details: {
        name: p.name,
        market: p.market,
        region: p.region,
        plan: p.plan,
        seatLimit: p.seatLimit ?? null,
        frameworks,
        adminEmail: p.admin.email,
      },
    }),
    tenantAuditQuery(sql, {
      orgId,
      userId: opSub,
      action: 'tenant.provisioned',
      resourceType: 'organisation',
      resourceId: orgId,
      ip: ctx.ip,
      details: { operator: ctx.operatorEmail, plan: p.plan, region: p.region, adminEmail: p.admin.email },
    }),
  ])

  const url = inviteUrl(token)
  const d = await deliverInvitation({
    email: p.admin.email,
    name: p.admin.name,
    locale,
    market: p.market,
    orgName: orgDisplayName({ name: p.name, name_zh: p.nameZh }, locale),
    inviterName: 'Nexus',
    roleName: locale === 'zh' ? SYSTEM_ROLES.platform_admin.nameZh : SYSTEM_ROLES.platform_admin.name,
    url,
    expiresAt,
  })
  return created({
    tenant: await tenantRow(sql, orgId),
    invitation: { id: inviteId, email: p.admin.email, inviteUrl: url, expiresAt, delivered: d.delivered },
  })
}

// ─── Views ──────────────────────────────────────────────────────────────

export const tenantViews = {
  list: defineAction({
    permission: PERMISSION,
    schema: tenantViewQueries.list,
    run: (ctx: OperatorContext) => listTenants(ctx.db),
  }),

  meta: defineAction({
    permission: PERMISSION,
    schema: tenantViewQueries.meta,
    // Configured regions only (primary first): an org is never created where its data could not be stored.
    run: async (ctx: OperatorContext) => ({
      regions: configuredRegions(),
      primaryRegion: primaryRegion(),
      allRegions: REGIONS,
      frameworks: await frameworkCatalogue(ctx.db),
      plans: PLANS,
      inviteTtlDays: INVITE_TTL_DAYS,
    }),
  }),

  audit: defineAction({
    permission: PERMISSION,
    schema: tenantViewQueries.audit,
    run: (ctx: OperatorContext, i) => ctx.db`
      SELECT l.id, l.operator_email, l.action, l.target_org_id, o.name AS target_name, l.details, l.created_at
      FROM platform_audit_log l LEFT JOIN organisations o ON o.id = l.target_org_id
      WHERE (${i.id ?? null}::uuid IS NULL OR l.target_org_id = ${i.id ?? null}::uuid)
      ORDER BY l.created_at DESC LIMIT 200
    `,
  }),

  detail: defineAction({
    permission: PERMISSION,
    schema: tenantViewQueries.detail,
    run: async (ctx: OperatorContext, i) => {
      const sql = ctx.db
      const tenant = await requireTenant(ctx, i.id)
      const [setup, inviteRows, grantRows, audit] = await Promise.all([
        computeSetupState(sql, i.id),
        sql`SELECT id, email, name, status, expires_at, revoked_at, created_at, accepted_at, send_count
            FROM invitations WHERE org_id = ${i.id} AND kind = 'first_admin' ORDER BY created_at DESC`,
        sql`SELECT id, operator_email, reason, duration_minutes, status, requested_at, decided_at, expires_at
            FROM support_access_grants WHERE org_id = ${i.id} ORDER BY requested_at DESC LIMIT 20`,
        sql`SELECT id, operator_email, action, details, created_at FROM platform_audit_log
            WHERE target_org_id = ${i.id} ORDER BY created_at DESC LIMIT 50`,
      ])
      const invites = inviteRows as Array<Record<string, unknown> & { status: string; expires_at: string }>
      const grants = grantRows as Array<Record<string, unknown> & { status: string; expires_at: string | null }>
      const now = new Date()
      return {
        ...tenant,
        setup: setup
          ? {
              steps: setup.steps.map((s) => ({ key: s.key, done: s.done })),
              completed: setup.completed,
              total: setup.total,
              kickoffAt: setup.kickoffAt,
            }
          : null,
        adminInvitations: invites.map((inv) => ({
          ...inv,
          status: inv.status === 'pending' && new Date(inv.expires_at) <= now ? 'expired' : inv.status,
        })),
        supportGrants: grants.map((g) => ({
          ...g,
          active: g.status === 'approved' && g.expires_at != null && new Date(g.expires_at) > now,
        })),
        audit,
      }
    },
  }),

  /** Read-only configuration snapshot, behind an approved support grant; the read itself is audited on both sides. */
  support: defineAction({
    permission: PERMISSION,
    schema: tenantViewQueries.support,
    run: async (ctx: OperatorContext, i) => {
      const sql = ctx.db
      await requireTenant(ctx, i.id)
      const grant = await activeSupportGrant(sql, i.id, ctx.principal.sub)
      if (!grant) throw httpError.forbidden('support_access_required')
      const [setup, entities, members, invitations] = await Promise.all([
        computeSetupState(sql, i.id),
        sql`SELECT id, parent_id, type, name FROM org_entities WHERE org_id = ${i.id} ORDER BY created_at`,
        sql`SELECT u.name, u.email, u.is_active, COALESCE(array_agg(r.slug) FILTER (WHERE r.id IS NOT NULL), '{}') AS roles
            FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
            WHERE u.org_id = ${i.id} GROUP BY u.id ORDER BY u.created_at`,
        listInvitations(sql, i.id),
      ])
      await sql.transaction([
        platformAuditQuery(sql, {
          operator: operatorOf(ctx),
          action: 'support.read',
          targetOrgId: i.id,
          details: { grantId: grant.id },
          ip: ctx.ip,
        }),
        tenantAuditQuery(sql, {
          orgId: i.id,
          userId: ctx.principal.sub,
          action: 'support.read',
          resourceType: 'support_access',
          resourceId: grant.id,
          details: { operator: ctx.operatorEmail },
          ip: ctx.ip,
        }),
      ])
      return { grant, setup, entities, members, invitations }
    },
  }),
} satisfies Registry<OperatorContext>

// ─── Actions ────────────────────────────────────────────────────────────

export const tenantActions = {
  provision: defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies.provision,
    run: (ctx: OperatorContext, i) => provision(ctx, i),
  }),

  suspend: defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies.suspend,
    run: (ctx: OperatorContext, i) => setStatus(ctx, i.id, 'suspend', i.reason),
  }),

  reactivate: defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies.reactivate,
    run: (ctx: OperatorContext, i) => setStatus(ctx, i.id, 'reactivate', i.reason),
  }),

  /** A fresh link for the newest first-admin invitation (the old token stops working). */
  'resend-invite': defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies['resend-invite'],
    run: async (ctx: OperatorContext, i) => {
      const sql = ctx.db
      const tenant = await requireTenant(ctx, i.id)
      const rows = (await sql`
        SELECT id, email, name, locale, status, expires_at FROM invitations
        WHERE org_id = ${i.id} AND kind = 'first_admin' ORDER BY created_at DESC LIMIT 1
      `) as Array<{
        id: string
        email: string
        name: string | null
        locale: string | null
        status: string
        expires_at: string
      }>
      const inv = rows.at(0)
      if (!inv) throw httpError.notFound()
      if (inv.status === 'accepted' || inv.status === 'revoked') throw httpError.conflict(`already_${inv.status}`)
      const { token, hash } = newInviteToken()
      const expiresAt = inviteExpiry()
      await sql.transaction([
        sql`UPDATE invitations SET token_hash = ${hash}, expires_at = ${expiresAt}, status = 'pending', send_count = send_count + 1, last_sent_at = now()
            WHERE id = ${inv.id} AND status IN ('pending', 'expired')`,
        platformAuditQuery(sql, {
          operator: operatorOf(ctx),
          action: 'tenant.resend_admin_invite',
          targetOrgId: i.id,
          details: { email: inv.email },
          ip: ctx.ip,
        }),
        tenantAuditQuery(sql, {
          orgId: i.id,
          userId: ctx.principal.sub,
          action: 'invitation.resend',
          resourceType: 'invitation',
          resourceId: inv.id,
          details: { email: inv.email, operator: ctx.operatorEmail },
          ip: ctx.ip,
        }),
      ])
      const url = inviteUrl(token)
      const d = await deliverInvitation({
        email: inv.email,
        name: inv.name,
        locale: inv.locale,
        market: tenant.market,
        orgName: orgDisplayName(
          { name: tenant.name, name_zh: tenant.nameZh },
          inv.locale ?? (tenant.market === 'cn' ? 'zh' : 'en'),
        ),
        inviterName: 'Nexus',
        roleName: inv.locale === 'zh' ? SYSTEM_ROLES.platform_admin.nameZh : SYSTEM_ROLES.platform_admin.name,
        url,
        expiresAt,
      })
      return { email: inv.email, inviteUrl: url, expiresAt, delivered: d.delivered }
    },
  }),

  /**
   * Push a dated trial's end out, from the later of the current end and now —
   * an expired trial gets `days` from today; reminders re-arm for the new end.
   */
  'extend-trial': defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies['extend-trial'],
    run: async (ctx: OperatorContext, i) => {
      const sql = ctx.db
      const tenant = await requireTenant(ctx, i.id)
      if (tenant.plan !== 'trial' || !tenant.trialEndsAt) throw httpError.conflict('not_on_trial')
      const reason = i.reason || null
      const details = { days: i.days, reason, previousEnd: tenant.trialEndsAt }
      await sql.transaction([
        sql`UPDATE organisations SET trial_ends_at = GREATEST(trial_ends_at, now()) + make_interval(days => ${i.days}::int)
            WHERE id = ${i.id} AND plan = 'trial' AND trial_ends_at IS NOT NULL`,
        sql`DELETE FROM trial_notices WHERE org_id = ${i.id}`,
        platformAuditQuery(sql, {
          operator: operatorOf(ctx),
          action: 'tenant.extend_trial',
          targetOrgId: i.id,
          details,
          ip: ctx.ip,
        }),
        tenantAuditQuery(sql, {
          orgId: i.id,
          userId: ctx.principal.sub,
          action: 'tenant.trial_extended',
          resourceType: 'organisation',
          resourceId: i.id,
          details: { ...details, operator: ctx.operatorEmail },
          ip: ctx.ip,
        }),
      ])
      return tenantRow(sql, i.id)
    },
  }),

  /**
   * Make a trial organisation a full-platform customer (no upgrade request
   * needed): plan, optional seat limit, trial end cleared, open requests
   * closed as converted, audited on both sides — one transaction
   * (server/tenancy/fullPlatform.ts convertToFullPlatform). The client's admins are then
   * told, best-effort: `clientEmailed` says whether the email went out.
   */
  'convert-to-full': defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies['convert-to-full'],
    run: async (ctx: OperatorContext, i) => {
      const sql = ctx.db
      await requireTenant(ctx, i.id)
      const out = await convertToFullPlatform(sql, {
        orgId: i.id,
        plan: i.plan,
        seats: i.seats,
        reason: i.reason || null,
        operator: operatorOf(ctx),
        ip: ctx.ip || null,
      })
      let clientEmailed = false
      try {
        clientEmailed = (await announceFullPlatformActive(sql, i.id, out.requesterId)).emailed
      } catch (e) {
        log.warn('full platform announcement failed', { orgId: i.id, err: e })
      }
      return { tenant: await tenantRow(sql, i.id), clientEmailed, closedRequestIds: out.closedRequestIds }
    },
  }),

  /** Ask the tenant's admins for time-boxed, read-only support access; they approve or deny it in their console. */
  'request-support': defineAction({
    permission: PERMISSION,
    schema: tenantActionBodies['request-support'],
    run: async (ctx: OperatorContext, i) => {
      const sql = ctx.db
      const tenant = await requireTenant(ctx, i.id)
      if (tenant.status !== 'active') throw httpError.conflict('tenant_suspended')
      const grantId = crypto.randomUUID()
      try {
        await sql.transaction([
          sql`INSERT INTO support_access_grants (id, org_id, operator_user_id, operator_email, reason, duration_minutes)
              VALUES (${grantId}, ${i.id}, ${ctx.principal.sub}, ${ctx.operatorEmail}, ${i.reason}, ${i.minutes})`,
          platformAuditQuery(sql, {
            operator: operatorOf(ctx),
            action: 'support.request',
            targetOrgId: i.id,
            details: { grantId, minutes: i.minutes, reason: i.reason },
            ip: ctx.ip,
          }),
          tenantAuditQuery(sql, {
            orgId: i.id,
            userId: ctx.principal.sub,
            action: 'support.request',
            resourceType: 'support_access',
            resourceId: grantId,
            details: { operator: ctx.operatorEmail, minutes: i.minutes, reason: i.reason },
            ip: ctx.ip,
          }),
        ])
      } catch (e) {
        // uq_support_access_open: one waiting request per tenant.
        if (isPgError(e) && e.code === '23505') {
          throw new AppError(409, 'already_requested', { cause: e })
        }
        throw e
      }
      const admins = (await sql`
        SELECT DISTINCT u.id, u.email FROM users u
        JOIN user_roles ur ON ur.user_id = u.id JOIN role_permissions rp ON rp.role_id = ur.role_id
        JOIN permissions p ON p.id = rp.permission_id
        WHERE u.org_id = ${i.id} AND u.is_active = true AND p.resource = 'admin' AND p.action = 'org'
      `) as Array<{ id: string; email: string }>
      for (const a of admins) {
        await notify({
          orgId: i.id,
          userId: a.id,
          toEmail: a.email,
          kind: 'support_request',
          subject: 'Nexus support has requested access',
          message: {
            key: 'notify.support_request',
            params: { operator: ctx.operatorEmail, minutes: i.minutes, reason: i.reason },
          },
          route: '/admin/users#support',
        }).catch((err: unknown) => {
          log.warn('support request notification failed', { orgId: i.id, err })
        })
      }
      return created({ id: grantId, status: 'pending' })
    },
  }),
} satisfies Registry<OperatorContext>
