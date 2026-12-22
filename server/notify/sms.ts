import crypto from 'crypto'
import { OTP_RULES } from '../../shared/phone.js'

/**
 * SMS delivery for phone sign-in codes.
 *
 * A mainland deployment needs a licensed SMS provider (Alibaba Cloud SMS,
 * Tencent Cloud SMS) with an approved signature (短信签名) and template
 * (短信模板). Adapters register in ADAPTERS keyed by `SMS_PROVIDER`.
 *
 *   SMS_PROVIDER set + adapter exists   → real delivery.
 *   SMS_PROVIDER set, no adapter        → refused (misconfiguration).
 *   unset, local dev / CI               → demo sender: the code is always
 *                                         000000 and nothing is sent.
 *   unset, any deployment               → refused: phone sign-in is off
 *     (NODE_ENV=production or any Vercel environment, previews included).
 *
 * There is no adapter in this release, so production refuses phone sign-in
 * until one is added; the UI says so instead of pretending to send.
 */
export interface SmsSender {
  id: string
  demo: boolean
  /** Returns the code that was delivered (the demo sender delivers DEMO_CODE). */
  sendCode(phoneE164: string, locale: 'en' | 'zh'): Promise<string>
}

export const DEMO_CODE = '000000'

type Env = Record<string, string | undefined>

const ADAPTERS: Record<string, (env: Env) => SmsSender> = {}

const DEMO_SENDER: SmsSender = {
  id: 'demo',
  demo: true,
  async sendCode() {
    return DEMO_CODE
  },
}

export function smsSender(env: Env = process.env): SmsSender | null {
  const provider = env.SMS_PROVIDER?.trim()
  if (provider) return ADAPTERS[provider]?.(env) ?? null
  if (env.NODE_ENV === 'production' || env.VERCEL) return null
  return DEMO_SENDER
}

/** True when real SMS delivery is available (for /api/health). */
export function smsConfigured(env: Env = process.env): boolean {
  const s = smsSender(env)
  return Boolean(s && !s.demo)
}

/** A fresh numeric code for real providers. */
export function randomCode(): string {
  return String(crypto.randomInt(0, 10 ** OTP_RULES.codeLength)).padStart(OTP_RULES.codeLength, '0')
}

export function hmacKey(env: Env = process.env): string {
  const k = env.OTP_HMAC_KEY || env.JWT_SECRET
  if (!k || k.length < 32) throw new Error('JWT_SECRET (or OTP_HMAC_KEY) must be set, ≥32 chars')
  return k
}

/** HMAC of phone + code; the code itself is never stored. */
export function hashCode(phoneE164: string, code: string, env: Env = process.env): string {
  return crypto.createHmac('sha256', hmacKey(env)).update(`nexus.otp.v1:${phoneE164}:${code}`).digest('hex')
}

export function codesMatch(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex')
  const y = Buffer.from(b, 'hex')
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}
