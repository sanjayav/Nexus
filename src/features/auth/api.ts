/**
 * Self-serve sign-up (api/auth/signup.ts): start → 6-digit e-mail code →
 * verify (creates the organisation on a 90-day trial and returns the same
 * session payload as login). Public endpoints: no session token is sent.
 */
import { request } from '../../lib/http/client'
import type { LoginResponse } from '../../lib/api/auth'
import type { SignupLocale, SignupMarket } from '../../../shared/signup'

export interface SignupInput {
  name: string
  email: string
  company: string
  password: string
  market: SignupMarket
  locale: SignupLocale
  consent: true
}

/** 202 from start and resend. `demo` is true only outside production with no e-mail provider (code 000000). */
export interface SignupPending {
  verificationId: string
  expiresIn: number
  resendIn: number
  demo?: boolean
}

export const signup = {
  start: (input: SignupInput) => request<SignupPending>('/auth/signup', { method: 'POST', json: input, auth: false }),
  verify: (verificationId: string, code: string) =>
    request<LoginResponse & { expiresAt?: string }>('/auth/signup', {
      method: 'POST',
      query: { action: 'verify' },
      json: { verificationId, code },
      auth: false,
    }),
  resend: (verificationId: string) =>
    request<SignupPending>('/auth/signup', {
      method: 'POST',
      query: { action: 'resend' },
      json: { verificationId },
      auth: false,
    }),
}
