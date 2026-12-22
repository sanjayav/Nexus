import * as bcrypt from 'bcryptjs'
import * as crypto from 'node:crypto'
import { z } from 'zod'
import { route, accepted as acceptedReply, created, type Reply } from '../../server/http/route.js'
import { AppError, type Details } from '../../server/http/errors.js'
import type { PublicContext } from '../../server/http/context.js'
import { email } from '../../server/http/validate.js'
import { log } from '../../server/http/log.js'
import { issueSession } from '../../server/auth/tokens.js'
import { loadSessionUser } from '../../server/auth/sessionUser.js'
import { platformAuditQuery, tenantAuditQuery } from '../../server/tenancy/operator.js'
import {
  appBaseUrl,
  emailConfigured,
  renderSignupCodeEmail,
  renderSignupExistingAccountEmail,
  sendEmail,
} from '../../server/notify/email.js'
import { normalizeLocale, resolveLocale, type Locale } from '../../server/i18n/messages.js'
import { codesMatch, hmacKey, randomCode } from '../../server/notify/sms.js'
import { parseRegion, type Region } from '../../shared/regions.js'
import { primaryRegion, regionEnvVar, type Sql } from '../../server/platform/db.js'
import {
  consumeSignupVerification,
  countSignupCodeFailure,
  createSelfServeAccount,
  loadSignupVerification,
  rotateSignupCode,
  signupEmailTaken,
  startSignupVerification,
  type SignupVerificationRow,
} from '../../server/auth/signupRepo.js'
import { PASSWORD_RULES, SIGNUP_LOCALES, SIGNUP_MARKETS, SIGNUP_RULES } from '../../shared/signup.js'
import { TRIAL_DAYS, TRIAL_SEAT_LIMIT } from '../../shared/subscription.js'

/**
 * /api/auth/signup — self-serve: create an organisation on a 90-day trial.
 *
 *   POST                  {name, email, company, password, market, locale, consent:true}
 *                         → 202 {verificationId, expiresIn, resendIn[, demo]}
 *   POST ?action=verify   {verificationId, code} → 201 {token, expiresAt, user}  (the login session; user.homeRoute = '/setup')
 *   POST ?action=resend   {verificationId}       → 202 {verificationId, expiresIn, resendIn[, demo]}
 *
 * Nothing is created until the emailed 6-digit code is verified. The pending
 * account waits in `signup_verifications.payload` (bcrypt hash, never the
 * password); only an HMAC of the code is stored. A code lives 15 minutes and
 * the 5th wrong try expires it; a new one may be requested every 60 s, up to
 * 5 sends. Per-IP and per-address rate limits fail closed.
 *
 * An address that already has an account gets the SAME 202 answer, and an
 * email telling its owner to sign in instead — so the endpoint cannot be used
 * to discover who is a customer, and such an attempt can never verify.
 *
 * Verification creates, in ONE transaction, the organisation exactly like
 * operator provisioning does (server/tenancy/provision.ts: settings, system roles, root
 * entity, setup state; a `cn` market starts with AI off), on plan 'trial' with
 * trial_ends_at = now() + 90 days, plus the user as platform_admin and audit
 * rows on both sides.
 *
 * Email: with no provider configured, a deployment (NODE_ENV=production or any
 * Vercel environment) answers 503 `email_not_configured`; only local dev and CI
 * fall back to the code 000000, with `demo: true` in the answer.
 */
const startSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email,
  company: z.string().trim().min(2).max(200),
  password: z.string().min(PASSWORD_RULES.min).max(PASSWORD_RULES.max),
  market: z.enum(SIGNUP_MARKETS),
  locale: z.enum(SIGNUP_LOCALES),
  consent: z.literal(true),
})
const verifySchema = z.object({ verificationId: z.guid(), code: z.string().regex(/^\d{6}$/) })
const resendSchema = z.object({ verificationId: z.guid() })

interface PendingAccount {
  name: string
  company: string
  market: 'global' | 'cn'
  locale: 'en' | 'zh'
  passwordHash?: string
  consent?: { terms: true; privacy: true; personalInfo: boolean; at: string; ip: string }
  /** The address already had an account: this attempt can never verify. */
  existing?: true
}

type VerificationRow = SignupVerificationRow<PendingAccount>

/** HMAC of verification id + code; the code itself is never stored. */
export function hashSignupCode(verificationId: string, code: string): string {
  return crypto.createHmac('sha256', hmacKey()).update(`nexus.signup.v1:${verificationId}:${code}`).digest('hex')
}

/** A real deployment: production Node, or any Vercel environment (previews included). */
export function isDeployed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' || Boolean(env.VERCEL)
}

/**
 * Local development and CI only: with no email provider the demo code is used
 * (like the SMS demo sender). Never on a deployment, whatever NODE_ENV says.
 */
export function signupDemoMode(env: NodeJS.ProcessEnv = process.env, emailOn = emailConfigured()): boolean {
  return !emailOn && !isDeployed(env)
}

function demoMode(): boolean {
  return signupDemoMode()
}

/**
 * Region a self-serve organisation is created in: SIGNUP_REGION, default
 * PRIMARY_DATA_REGION. This handler writes to DATABASE_URL (the primary
 * region's database), so another region is accepted only when its
 * DATABASE_URL_<REGION> is that same database; otherwise sign-up is
 * unavailable (503 region_unavailable).
 */
export function signupRegion(env: Record<string, string | undefined> = process.env): Region | null {
  if (!env.DATABASE_URL) return null
  const primary = primaryRegion(env)
  const region = parseRegion((env.SIGNUP_REGION ?? '').trim() || primary)
  if (!region) return null
  if (region === primary) return region
  return env[regionEnvVar(region, env)] === env.DATABASE_URL ? region : null
}

const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/

const actionQuery = z.object({ action: z.enum(['verify', 'resend']).optional() })

export default route({ auth: 'public' }).post({
  query: actionQuery,
  handler: (ctx) => {
    if (ctx.query.action === 'verify') return verify(ctx)
    if (ctx.query.action === 'resend') return resend(ctx)
    return start(ctx)
  },
})

function headerLocale(ctx: PublicContext): Locale {
  return resolveLocale({ acceptLanguage: ctx.req.headers['accept-language'] })
}

/** Sign-up failures answer in the language chosen on the form (or of the pending account). */
const SIGNUP_WORDING = new Set(['invalid_input', 'region_unavailable'])
function fail(
  status: number,
  locale: Locale,
  code: string,
  details?: Details,
  headers?: Record<string, string>,
): AppError {
  return new AppError(status, code, {
    locale,
    details,
    headers,
    messageKey: SIGNUP_WORDING.has(code) ? `signup.${code}` : undefined,
  })
}

async function deliverCode(
  row: { id: string; email: string; payload: PendingAccount },
  code: string,
): Promise<boolean> {
  const locale = normalizeLocale(row.payload.locale) ?? 'en'
  if (demoMode()) {
    log.info(
      row.payload.existing
        ? `signup demo mode: ${row.email} already has an account; no code issued`
        : `signup demo mode: code for ${row.email} is ${code}`,
    )
    return true
  }
  const base = appBaseUrl()
  const mail = row.payload.existing
    ? renderSignupExistingAccountEmail(locale, {
        name: row.payload.name,
        signInUrl: `${base}/login`,
        resetUrl: `${base}/forgot-password`,
      })
    : renderSignupCodeEmail(locale, {
        name: row.payload.name,
        company: row.payload.company,
        code,
        minutes: SIGNUP_RULES.codeTtlSeconds / 60,
      })
  const sent = await sendEmail({ to: row.email, ...mail })
  // The existing-account notice is best-effort: its failure must not change the answer.
  return sent.ok || Boolean(row.payload.existing)
}

function pending(id: string): Reply {
  return acceptedReply({
    verificationId: id,
    expiresIn: SIGNUP_RULES.codeTtlSeconds,
    resendIn: SIGNUP_RULES.resendSeconds,
    ...(demoMode() ? { demo: true } : {}),
  })
}

function bodyOf(ctx: PublicContext): Record<string, unknown> {
  const raw: unknown = ctx.req.body
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
}

async function start(ctx: PublicContext): Promise<Reply> {
  const ip = ctx.ip
  await ctx.rateLimit({ key: `signup:ip:${ip}`, windowSeconds: 600, max: 10, failClosed: true })
  const body = bodyOf(ctx)
  const locale = normalizeLocale(body.locale) ?? headerLocale(ctx)
  const parsed = startSchema.safeParse(body)
  if (!parsed.success) {
    if (body.consent !== true) throw fail(422, locale, 'consent_required')
    const fields = Object.fromEntries(
      parsed.error.issues.map((i) => [typeof i.path[0] === 'string' ? i.path[0] : '', i.code]),
    )
    throw fail(400, locale, 'invalid_input', { fields })
  }
  const p = parsed.data
  await ctx.rateLimit({ key: `signup:email:${p.email}`, windowSeconds: 3600, max: 5, failClosed: true })

  if (!emailConfigured() && isDeployed()) {
    log.error('signup closed: no email provider configured (SMTP_HOST / RESEND_API_KEY)')
    throw fail(503, p.locale, 'email_not_configured')
  }
  if (!signupRegion()) throw fail(503, p.locale, 'region_unavailable')

  const sql = ctx.db
  // Hash first, so the answer takes as long whether or not the address has an account.
  const passwordHash = await bcrypt.hash(p.password, 10)
  const existing = await signupEmailTaken(sql, p.email)

  const id = crypto.randomUUID()
  const code = demoMode() ? '000000' : randomCode()
  const payload: PendingAccount = existing
    ? { name: p.name, company: p.company, market: p.market, locale: p.locale, existing: true }
    : {
        name: p.name,
        company: p.company,
        market: p.market,
        locale: p.locale,
        passwordHash,
        consent: { terms: true, privacy: true, personalInfo: p.market === 'cn', at: new Date().toISOString(), ip },
      }
  // An existing address gets a code that was never sent, so it can never verify.
  const codeHash = hashSignupCode(id, existing ? `x${randomCode()}` : code)
  // A new attempt supersedes any open one for the same address.
  await startSignupVerification(sql, {
    id,
    email: p.email,
    codeHash,
    payload,
    ip,
    ttlSeconds: SIGNUP_RULES.codeTtlSeconds,
  })
  if (!(await deliverCode({ id, email: p.email, payload }, code))) {
    await consumeSignupVerification(sql, id)
    throw fail(502, p.locale, 'send_failed')
  }
  return pending(id)
}

function loadRow(sql: Sql, id: string): Promise<VerificationRow | null> {
  return loadSignupVerification<PendingAccount>(sql, id, SIGNUP_RULES.resumeHours)
}

const tooSoon = (locale: Locale, retryAfter: number) =>
  fail(429, locale, 'resend_too_soon', { retryAfter }, { 'Retry-After': String(retryAfter) })

async function resend(ctx: PublicContext): Promise<Reply> {
  await ctx.rateLimit({ key: `signup:resend:ip:${ctx.ip}`, windowSeconds: 600, max: 10, failClosed: true })
  let locale = headerLocale(ctx)
  const parsed = resendSchema.safeParse(bodyOf(ctx))
  if (!parsed.success) throw fail(400, locale, 'invalid_input')
  const sql = ctx.db
  const row = await loadRow(sql, parsed.data.verificationId)
  if (row) locale = normalizeLocale(row.payload.locale) ?? locale
  if (!row?.resumable) throw fail(410, locale, 'verification_expired')
  if (row.send_count >= SIGNUP_RULES.maxSends) throw fail(429, locale, 'resend_limit')
  if (row.since_last_send < SIGNUP_RULES.resendSeconds)
    throw tooSoon(locale, SIGNUP_RULES.resendSeconds - row.since_last_send)
  const code = demoMode() ? '000000' : randomCode()
  const codeHash = hashSignupCode(row.id, row.payload.existing ? `x${randomCode()}` : code)
  // Atomic: a second resend inside the cooldown updates nothing.
  const rotated = await rotateSignupCode(sql, {
    id: row.id,
    codeHash,
    ttlSeconds: SIGNUP_RULES.codeTtlSeconds,
    maxSends: SIGNUP_RULES.maxSends,
    resendSeconds: SIGNUP_RULES.resendSeconds,
  })
  if (!rotated) throw tooSoon(locale, SIGNUP_RULES.resendSeconds)
  if (!(await deliverCode(row, code))) throw fail(502, locale, 'send_failed')
  return pending(row.id)
}

async function verify(ctx: PublicContext): Promise<Reply> {
  const ip = ctx.ip
  await ctx.rateLimit({ key: `signup:verify:ip:${ip}`, windowSeconds: 300, max: 20, failClosed: true })
  let locale = headerLocale(ctx)
  const parsed = verifySchema.safeParse(bodyOf(ctx))
  if (!parsed.success) throw fail(400, locale, 'invalid_input')
  const { verificationId, code } = parsed.data
  await ctx.rateLimit({ key: `signup:verify:id:${verificationId}`, windowSeconds: 300, max: 10, failClosed: true })

  const sql = ctx.db
  const row = await loadRow(sql, verificationId)
  if (row) locale = normalizeLocale(row.payload.locale) ?? locale
  if (!row?.live) throw fail(410, locale, 'verification_expired')

  if (row.payload.existing || !row.payload.passwordHash || !codesMatch(row.code_hash, hashSignupCode(row.id, code))) {
    // Count the failure atomically; the 5th wrong try expires the code (a new one can be requested).
    const used = (await countSignupCodeFailure(sql, row.id, SIGNUP_RULES.maxAttempts)) ?? SIGNUP_RULES.maxAttempts
    if (used >= SIGNUP_RULES.maxAttempts) throw fail(429, locale, 'too_many_attempts')
    throw fail(400, locale, 'code_invalid', { attemptsLeft: SIGNUP_RULES.maxAttempts - used })
  }

  const region = signupRegion()
  if (!region) throw fail(503, locale, 'region_unavailable')
  const a = row.payload
  const orgId = crypto.randomUUID()
  const rootId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const userLocale = a.locale
  const consent = a.consent ?? {
    terms: true,
    privacy: true,
    personalInfo: a.market === 'cn',
    at: new Date().toISOString(),
    ip,
  }
  const auditDetails = {
    email: row.email,
    company: a.company,
    market: a.market,
    region,
    trialDays: TRIAL_DAYS,
    consent,
  }

  try {
    // Consume first: a second verify of the same code (or a racing one) aborts.
    await createSelfServeAccount(
      sql,
      {
        verificationId: row.id,
        maxAttempts: SIGNUP_RULES.maxAttempts,
        tenant: {
          orgId,
          rootEntityId: rootId,
          name: a.company,
          nameZh: HAN.test(a.company) ? a.company : null,
          market: a.market,
          region,
          plan: 'trial',
          seatLimit: TRIAL_SEAT_LIMIT,
          frameworks: null,
          provisionedBy: null,
          settingsUpdatedBy: row.email,
          signupSource: 'self_serve',
          trialDays: TRIAL_DAYS,
        },
        user: { id: userId, email: row.email, name: a.name, passwordHash: a.passwordHash, locale: userLocale },
      },
      [
        platformAuditQuery(sql, {
          operator: { sub: userId, email: row.email },
          action: 'tenant.self_serve_signup',
          targetOrgId: orgId,
          details: auditDetails,
          req: ctx.req,
        }),
        tenantAuditQuery(sql, {
          orgId,
          userId,
          action: 'tenant.self_serve_signup',
          resourceType: 'organisation',
          resourceId: orgId,
          details: auditDetails,
          req: ctx.req,
        }),
      ],
    )
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg.includes('nexus_guard:signup_verification_used')) throw fail(410, locale, 'verification_expired')
    if (msg.includes('users_email_key')) throw fail(409, locale, 'email_taken')
    throw err
  }

  const user = await loadSessionUser(sql, userId)
  if (!user) throw new AppError(500, 'server_error', { log: 'session user missing after sign-up' })
  const session = await issueSession(sql, { sub: userId, org: orgId, email: row.email, org_region: region })
  // A new organisation starts on the setup checklist.
  return created({ token: session.token, expiresAt: session.expiresAt, user: { ...user, homeRoute: '/setup' } })
}
