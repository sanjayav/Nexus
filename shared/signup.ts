/**
 * Self-serve sign-up rules, shared by api/auth/signup.ts and the SPA's
 * /signup pages (copy such as "the code expires in 15 minutes").
 */
export const SIGNUP_RULES = {
  /** Digits in the emailed verification code. */
  codeLength: 6,
  /** A code is valid for 15 minutes. */
  codeTtlSeconds: 15 * 60,
  /** The 5th wrong code expires it; a new one can be requested. */
  maxAttempts: 5,
  /** Minimum gap between two codes for one sign-up. */
  resendSeconds: 60,
  /** Codes sent per sign-up attempt (first send included). */
  maxSends: 5,
  /** A sign-up attempt can be resumed (resend) for this long. */
  resumeHours: 24,
} as const

/** Same policy as invitation acceptance (api/auth/register.ts). */
export const PASSWORD_RULES = { min: 8, max: 200 } as const

export const SIGNUP_MARKETS = ['global', 'cn'] as const
export type SignupMarket = (typeof SIGNUP_MARKETS)[number]
export const SIGNUP_LOCALES = ['en', 'zh'] as const
export type SignupLocale = (typeof SIGNUP_LOCALES)[number]
