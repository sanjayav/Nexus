import * as bcrypt from 'bcryptjs'
import * as crypto from 'node:crypto'
import { z } from 'zod'
import { orgRegion } from '../../server/platform/db.js'
import { route, created } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import { issueSession } from '../../server/auth/tokens.js'
import { loadSessionUser } from '../../server/auth/sessionUser.js'
import { effectiveStatus } from '../../server/invitations/tokens.js'
import { acceptInvitation, emailHasUser, findInvitationByToken } from '../../server/invitations/repo.js'
import { systemRole } from '../../shared/access/index.js'
import { PASSWORD_RULES } from '../../shared/signup.js'
import { resolveLocale } from '../../server/i18n/messages.js'

/**
 * /api/auth/register — accept an invitation (the `/register?token=` link).
 *
 *   GET  ?token=…                         → what the invitation is for (public, rate-limited)
 *   POST {token, name, password, consent} → creates the user, their role and their
 *                                           entity membership in ONE statement, marks the
 *                                           invitation accepted and returns a session.
 *
 * This route only joins an existing organisation. A first-admin invitation
 * from operator provisioning (/api/platform/tenants) is accepted here like any
 * other; a new organisation is created by self-serve sign-up
 * (/api/auth/signup), never here.
 *
 * Error codes (wire contract kept for the accept-invite page):
 *   400 invitation_required · 422 consent_required · 404 invalid · 403 tenant_suspended
 *   410 expired | revoked | accepted · 409 role_missing · 409 email_taken · 400 invalid_body
 */
const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/)
const acceptSchema = z.object({
  token: tokenSchema,
  name: z.string().trim().min(1).max(200),
  password: z.string().min(PASSWORD_RULES.min).max(PASSWORD_RULES.max),
  consent: z.literal(true),
  locale: z.enum(['en', 'zh']).optional(),
})

const invitationNotFound = () => new AppError(404, 'invalid', { messageKey: 'error.invitation_invalid' })
const INVITATION_GONE = {
  expired: 'error.invitation_expired',
  revoked: 'error.invitation_revoked',
  accepted: 'error.invitation_accepted',
} as const
const invitationGone = (status: string) =>
  new AppError(410, status, {
    messageKey:
      status in INVITATION_GONE ? INVITATION_GONE[status as keyof typeof INVITATION_GONE] : 'error.invitation_expired',
  })

export default route({ auth: 'public' })
  .get({
    rateLimit: (ctx) => ({ key: `invite-lookup:${ctx.ip}`, windowSeconds: 60, max: 30, failClosed: true }),
    handler: async (ctx) => {
      const token = tokenSchema.safeParse(ctx.req.query.token)
      if (!token.success) throw invitationNotFound()
      const inv = await findInvitationByToken(ctx.db, token.data)
      if (!inv) throw invitationNotFound()
      const sys = systemRole(inv.role_slug)
      return {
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
      }
    },
  })
  .post({
    rateLimit: (ctx) => ({ key: `register:${ctx.ip}`, windowSeconds: 600, max: 10, failClosed: true }),
    handler: async (ctx) => {
      const raw: unknown = ctx.req.body ?? {}
      const b = (typeof raw === 'object' && raw !== null ? raw : {}) as {
        token?: unknown
        consent?: unknown
        locale?: unknown
      }
      if (!b.token) {
        const locale = resolveLocale({ userLocale: b.locale, acceptLanguage: ctx.req.headers['accept-language'] })
        throw httpError.badRequest('invitation_required', { locale })
      }
      if (b.consent !== true) throw httpError.unprocessable('consent_required')
      const { token, name, password, locale } = acceptSchema.parse(raw)
      const sql = ctx.db

      const inv = await findInvitationByToken(sql, token)
      if (!inv) throw invitationNotFound()
      if (inv.org_status === 'suspended') throw httpError.forbidden('tenant_suspended')
      const status = effectiveStatus(inv)
      if (status !== 'pending') throw invitationGone(status)
      if (!inv.role_id) throw new AppError(409, 'role_missing', { messageKey: 'error.invitation_role_missing' })

      if (await emailHasUser(sql, inv.email)) throw httpError.conflict('email_taken')

      const userId = crypto.randomUUID()
      const hash = await bcrypt.hash(password, 10)
      const userLocale = locale ?? inv.locale ?? (inv.market === 'cn' ? 'zh' : null)
      let users: number
      try {
        users = await acceptInvitation(sql, {
          invitation: inv,
          userId,
          name,
          passwordHash: hash,
          locale: userLocale,
          ip: ctx.ip,
          auditDetails: {
            email: inv.email,
            role: inv.role_slug,
            entityId: inv.entity_id,
            kind: inv.kind,
            consent: { terms: true, privacy: true, personalInfo: inv.market === 'cn', at: new Date().toISOString() },
          },
        })
      } catch (err) {
        // A concurrent sign-up with the same address won the unique index.
        if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505')
          throw httpError.conflict('email_taken')
        throw err
      }
      if (users !== 1) throw invitationGone('expired')

      const user = await loadSessionUser(sql, userId)
      if (!user)
        throw new AppError(500, 'server_error', { log: 'accepted invitation but the new user could not be loaded' })
      const session = await issueSession(sql, {
        sub: userId,
        org: inv.org_id,
        email: user.email,
        org_region: orgRegion(inv.org_region),
      })
      return created({ token: session.token, expiresAt: session.expiresAt, user })
    },
  })
