import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import type { PublicContext } from '../../server/http/context.js'
import { log } from '../../server/http/log.js'
import { audit } from '../../server/platform/audit.js'
import { completeSignIn, type SignInResult } from '../../server/auth/signIn.js'
import {
  consumePhoneCode,
  countPhoneCodeFailure,
  findActivePhoneUser,
  findLivePhoneCode,
  findPhoneSignInUser,
  lastPhoneCodeAge,
  replacePhoneCode,
} from '../../server/auth/repo.js'
import { smsSender, hashCode, codesMatch, randomCode, type SmsSender } from '../../server/notify/sms.js'
import { PHONE_COUNTRY_CODES, OTP_RULES, toE164, maskE164 } from '../../shared/phone.js'

/**
 * POST /api/auth/otp — phone number + SMS code sign-in (mainland China, HK, Macau).
 *
 *   { action: 'send',   countryCode, phone }        → 200 { sent, resendIn, expiresIn, demo, maskedPhone }
 *   { action: 'verify', countryCode, phone, code }  → 200 { token, expiresAt, user } | { mfaRequired, tempToken }
 *
 * Rules (shared/phone.ts OTP_RULES): one send per number per 60 s, a code
 * lives 5 minutes, 5 wrong tries burn it, first success consumes it. Sends are
 * also capped per number (5 / hour) and per IP (10 / 10 min); verifies per IP
 * (20 / 5 min) and per number (10 / 5 min). All auth buckets fail closed.
 *
 * `send` answers identically whether or not the number has an account (a row
 * is written either way; unknown numbers can never verify), so the endpoint
 * cannot be used to discover who is a customer.
 *
 * Delivery (server/notify/sms.ts): outside production without a provider the demo
 * sender is used and the code is 000000. In production without a configured
 * provider both actions return 503 `sms_not_configured`.
 *
 * Errors: 400 invalid_body · phone_invalid · 401 code_invalid {attemptsLeft?} · 403 org_suspended
 *         429 resend_too_soon {retryAfter} · too_many_attempts · rate_limited · 502 send_failed · 503 sms_not_configured
 */
const base = {
  countryCode: z.enum(PHONE_COUNTRY_CODES),
  phone: z.string().min(1).max(32),
}
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send'), ...base }),
  z.object({ action: z.literal('verify'), ...base, code: z.string().regex(/^\d{6}$/) }),
])

function smsLocale(ctx: PublicContext): 'en' | 'zh' {
  const h = ctx.req.headers['accept-language']
  return (typeof h === 'string' ? h : '').toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

const codeInvalid = (attemptsLeft?: number) =>
  new AppError(401, 'code_invalid', {
    messageKey: 'error.otp_code_invalid',
    details: attemptsLeft != null ? { attemptsLeft } : undefined,
  })

export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body: schema,
  handler: async (ctx) => {
    const body = ctx.body
    const phone = toE164(body.countryCode, body.phone)
    if (!phone) throw httpError.badRequest('phone_invalid')
    const sender = smsSender()
    if (!sender) throw httpError.unavailable('sms_not_configured')
    return body.action === 'send' ? send(ctx, sender, phone) : verify(ctx, phone, body.code)
  },
})

interface SendResult {
  sent: true
  resendIn: number
  expiresIn: number
  demo: boolean
  maskedPhone: string
}

async function send(ctx: PublicContext, sender: SmsSender, phone: string): Promise<SendResult> {
  const { ip, db: sql } = ctx
  await ctx.rateLimit({ key: `otp:send:ip:${ip}`, windowSeconds: 600, max: 10, failClosed: true })
  await ctx.rateLimit({ key: `otp:send:phone:${phone}`, windowSeconds: 3600, max: 5, failClosed: true })
  const age = await lastPhoneCodeAge(sql, phone)
  if (age !== undefined && age < OTP_RULES.resendSeconds) {
    const retryAfter = OTP_RULES.resendSeconds - age
    throw new AppError(429, 'resend_too_soon', {
      details: { retryAfter },
      headers: { 'Retry-After': String(retryAfter) },
    })
  }

  const user = await findActivePhoneUser(sql, phone)

  // Only numbers with an account receive an SMS; everyone gets the same answer.
  let code: string
  try {
    code = user ? await sender.sendCode(phone, smsLocale(ctx)) : randomCode()
  } catch (err) {
    throw httpError.badGateway('send_failed', { log: `sms provider ${sender.id} failed`, cause: err })
  }
  await replacePhoneCode(sql, {
    phone,
    userId: user?.id ?? null,
    codeHash: hashCode(phone, code),
    provider: sender.id,
    ttlSeconds: OTP_RULES.ttlSeconds,
    ip,
  })
  if (user) {
    await audit({
      orgId: user.org_id,
      userId: user.id,
      action: 'auth.otp.sent',
      resourceType: 'user',
      resourceId: user.id,
      details: { provider: sender.id },
      ip,
    })
  }
  return {
    sent: true,
    resendIn: OTP_RULES.resendSeconds,
    expiresIn: OTP_RULES.ttlSeconds,
    demo: sender.demo,
    maskedPhone: maskE164(phone),
  }
}

async function verify(ctx: PublicContext, phone: string, code: string): Promise<SignInResult> {
  const { ip, db: sql } = ctx
  await ctx.rateLimit({ key: `otp:verify:ip:${ip}`, windowSeconds: 300, max: 20, failClosed: true })
  await ctx.rateLimit({ key: `otp:verify:phone:${phone}`, windowSeconds: 300, max: 10, failClosed: true })
  const row = await findLivePhoneCode(sql, phone)
  if (!row) throw codeInvalid()

  if (!codesMatch(row.code_hash, hashCode(phone, code))) {
    // Count the failure atomically; the 5th wrong try burns the code.
    const used = (await countPhoneCodeFailure(sql, row.id, OTP_RULES.maxAttempts)) ?? OTP_RULES.maxAttempts
    if (used >= OTP_RULES.maxAttempts) throw new AppError(429, 'too_many_attempts')
    throw codeInvalid(OTP_RULES.maxAttempts - used)
  }

  // Consume exactly once (a parallel verify with the same code loses).
  const consumed = await consumePhoneCode(sql, row.id)
  if (!consumed || !row.user_id) throw codeInvalid()

  const user = await findPhoneSignInUser(sql, row.user_id, phone)
  if (!user || !user.is_active) throw codeInvalid()
  if (user.org_status !== 'active') {
    log.warn('phone sign-in refused: organisation not active', { user: user.id })
    throw httpError.forbidden('org_suspended')
  }
  return completeSignIn(
    sql,
    { userId: user.id, orgId: user.org_id, email: user.email, region: user.region },
    { ip, method: 'phone' },
  )
}
