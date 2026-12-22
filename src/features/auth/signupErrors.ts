/**
 * Every sign-up error code (api/auth/signup.ts) → where it shows and which
 * localised copy explains it. Codes the form can point at a field go to that
 * field; the rest are a banner above the form or the code input.
 */
import { ApiError } from '../../lib/http/client'

export type SignupField = 'name' | 'email' | 'company' | 'password' | 'consent'

export interface SignupProblem {
  /** i18n key under `auth.signup.errors` / `auth.verify.errors`. */
  key: string
  field?: SignupField
  values?: Record<string, unknown>
  /** The code can no longer be used: send the visitor back to start again. */
  restart?: boolean
  /** Seconds before another code may be sent. */
  retryAfter?: number
  /** Attempts left on the current code. */
  attemptsLeft?: number
}

const FIELDS: readonly SignupField[] = ['name', 'email', 'company', 'password']

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** Starting a sign-up (POST /api/auth/signup). */
export function startProblem(err: unknown): SignupProblem {
  if (!(err instanceof ApiError)) return { key: 'auth.signup.errors.generic' }
  switch (err.code) {
    case 'consent_required':
      return { key: 'auth.signup.errors.consent', field: 'consent' }
    case 'invalid_input': {
      const fields = (err.details.fields ?? {}) as Record<string, unknown>
      const field = FIELDS.find((f) => f in fields)
      return field ? { key: `auth.signup.errors.${field}`, field } : { key: 'auth.signup.errors.invalid' }
    }
    case 'email_not_configured':
      return { key: 'auth.signup.errors.emailNotConfigured' }
    case 'region_unavailable':
      return { key: 'auth.signup.errors.regionUnavailable' }
    case 'send_failed':
      return { key: 'auth.signup.errors.sendFailed' }
    case 'rate_limited':
      return { key: 'auth.signup.errors.rateLimited' }
    case 'network_error':
    case 'timeout':
      return { key: 'auth.signup.errors.network' }
  }
  if (err.status === 429) return { key: 'auth.signup.errors.rateLimited' }
  return { key: 'auth.signup.errors.generic' }
}

/** Verifying or re-sending the code (POST ?action=verify | resend). */
export function verifyProblem(err: unknown): SignupProblem {
  if (!(err instanceof ApiError)) return { key: 'auth.verify.errors.generic' }
  switch (err.code) {
    case 'code_invalid': {
      const attemptsLeft = num(err.details.attemptsLeft)
      return attemptsLeft != null
        ? { key: 'auth.verify.errors.codeInvalidLeft', values: { count: attemptsLeft }, attemptsLeft }
        : { key: 'auth.verify.errors.codeInvalid' }
    }
    case 'too_many_attempts':
      return { key: 'auth.verify.errors.tooManyAttempts', attemptsLeft: 0 }
    case 'verification_expired':
      return { key: 'auth.verify.errors.expired', restart: true }
    case 'email_taken':
      return { key: 'auth.verify.errors.emailTaken', restart: true }
    case 'resend_too_soon': {
      const retryAfter = num(err.details.retryAfter) ?? num(Number(err.details.retryAfter))
      return { key: 'auth.verify.errors.resendTooSoon', retryAfter }
    }
    case 'resend_limit':
      return { key: 'auth.verify.errors.resendLimit' }
    case 'send_failed':
      return { key: 'auth.verify.errors.sendFailed' }
    case 'region_unavailable':
      return { key: 'auth.signup.errors.regionUnavailable' }
    case 'invalid_input':
      return { key: 'auth.verify.errors.codeInvalid' }
    case 'rate_limited':
      return { key: 'auth.verify.errors.rateLimited' }
    case 'network_error':
    case 'timeout':
      return { key: 'auth.signup.errors.network' }
  }
  if (err.status === 429) return { key: 'auth.verify.errors.rateLimited' }
  if (err.status === 410) return { key: 'auth.verify.errors.expired', restart: true }
  return { key: 'auth.verify.errors.generic' }
}
