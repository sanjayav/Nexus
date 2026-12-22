/**
 * /api/auth/* contracts: request bodies the server validates and the response
 * shapes the SPA reads. Sessions are 12-hour Bearer tokens; see refresh below.
 */
import { z } from 'zod'
import { PASSWORD_RULES } from '../signup.js'

const email = z.string().trim().toLowerCase().pipe(z.email().max(320))

export const loginBody = z.object({ email, password: z.string().min(1).max(200) })
export type LoginBody = z.infer<typeof loginBody>

export const forgotPasswordBody = z.object({ email })
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBody>

export const resetPasswordBody = z.object({
  token: z.string().min(1).max(500),
  password: z.string().min(PASSWORD_RULES.min).max(PASSWORD_RULES.max),
})
export type ResetPasswordBody = z.infer<typeof resetPasswordBody>

/**
 * GET /api/auth/providers: sign-in methods besides e-mail + password that this
 * deployment can complete. The sign-in page offers only these.
 */
export const signInProvidersDto = z.object({ phone: z.boolean() })
export type SignInProvidersDto = z.infer<typeof signInProvidersDto>

/** A session: Bearer token (12 h) and its expiry (ISO). */
export const sessionTokenDto = z.object({ token: z.string(), expiresAt: z.string() })
export type SessionTokenDto = z.infer<typeof sessionTokenDto>

/** Every sign-in answers either an MFA challenge or a session plus the user. */
export const mfaChallengeDto = z.object({ mfaRequired: z.literal(true), tempToken: z.string() })
export type MfaChallengeDto = z.infer<typeof mfaChallengeDto>

/**
 * Client contract for sessions:
 *  - store `token` and `expiresAt` from any sign-in answer;
 *  - POST /api/auth/refresh with the current Bearer token before `expiresAt`
 *    (when less than REFRESH_WHEN_SECONDS_LEFT remain, and on app start) and
 *    replace both;
 *  - 401 `reauth_required` (30 days after the last real sign-in),
 *    `session_revoked` (signed out everywhere / password reset),
 *    `session_expired` or `unauthorized` → clear the token and show sign-in;
 *  - DELETE /api/auth/sessions signs out on every device, this one included.
 */
export const REFRESH_WHEN_SECONDS_LEFT = 60 * 60

/**
 * Enterprise SSO hand-off (WorkOS). The callback never puts a session token in
 * a URL: it redirects to `${APP_BASE_URL}/?${SSO_CODE_PARAM}=<code>` with a
 * one-time exchange code (single use, SSO_CODE_TTL_SECONDS, stored hashed and
 * bound to an HttpOnly cookie on /api/auth/sso). The SPA removes the parameter
 * from the address bar at once and POSTs the code to SSO_EXCHANGE_PATH
 * (same origin, so the cookie goes with it); the answer is the same session
 * payload as every other sign-in ({ token, expiresAt, user }).
 * 400 `sso_code_invalid` → the code is unknown, used, expired or from another
 * browser: show the sign-in page.
 */
export const SSO_CODE_PARAM = 'sso_code'
export const SSO_EXCHANGE_PATH = '/api/auth/sso/exchange'
export const SSO_CODE_TTL_SECONDS = 60
export const ssoExchangeBody = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
export type SsoExchangeBody = z.infer<typeof ssoExchangeBody>

/**
 * The public demo (api/auth/demo.ts): one shared, read-only organisation
 * (organisations.is_public_demo) that anyone may explore from the sign-in page.
 *
 *   GET  /api/auth/demo            → PublicDemoDto. `enabled` is false when no
 *                                    organisation is the public demo or the
 *                                    deployment sets PUBLIC_DEMO=off; personas are
 *                                    the demo's active users (never Nexus staff),
 *                                    most senior role first, labelled in the
 *                                    caller's language.
 *   POST /api/auth/demo {userId}   → { token, expiresAt, user }: a normal session for
 *                                    that persona, marked as demo, living
 *                                    DEMO_SESSION_HOURS (refreshable for 12 hours).
 *                                    404 demo_unavailable · 404 demo_persona_not_found
 *                                    · 429 rate_limited (20 / 10 min per IP).
 *
 * Every demo session is read-only: a write answers 403 `demo_read_only`.
 */
export const DEMO_SESSION_HOURS = 2

export const demoPersonaDto = z.object({
  id: z.string(),
  name: z.string(),
  /** Most senior system role slug (shared/access), or null for custom roles only. */
  role: z.string().nullable(),
  roleLabel: z.string(),
})
export type DemoPersonaDto = z.infer<typeof demoPersonaDto>

export const publicDemoDto = z.object({ enabled: z.boolean(), personas: z.array(demoPersonaDto) })
export type PublicDemoDto = z.infer<typeof publicDemoDto>

export const demoSignInBody = z.object({ userId: z.guid() })
export type DemoSignInBody = z.infer<typeof demoSignInBody>
