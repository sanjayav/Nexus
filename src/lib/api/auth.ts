/**
 * Sign-in and account security (api/auth/*): password, phone OTP, SSO, MFA,
 * invitation acceptance and password reset. The session token itself is
 * stored by src/lib/session — callers hand the returned token to it.
 */
import { SSO_EXCHANGE_PATH, type PublicDemoDto, type SignInProvidersDto } from '../../../shared/contracts/auth'
import type { Subscription } from '../../../shared/subscription'
import { request } from '../http/client'
import type { InvitationLookup } from './tenancy'

export interface AuthUser {
  id: string
  orgId: string
  email: string
  name: string
  avatarUrl?: string
  preferredFrameworkId?: string
  roles: string[]
  roleNames: string[]
  permissions: string[]
  /** Session payload (server/auth/sessionUser.ts): most senior system role, landing route, Nexus staff flag. */
  primaryRole?: string | null
  homeRoute?: string
  isPlatformOperator?: boolean
  locale?: string | null
  /** Where the user may act: whole tenant, or these entities and their descendants. */
  scope?: SessionScope
  /** Free-trial / full-platform state of the organisation (never display `plan`). */
  subscription?: Subscription
  /** The shared, read-only public demo: every write answers 403 `demo_read_only`. */
  publicDemo?: boolean
}

export interface SessionScope {
  orgWide: boolean
  entities: Array<{ id: string; name: string; type: string }>
}

export interface LoginResponse {
  token: string
  user: AuthUser
}

export interface SsoDiscoverResponse {
  ssoAvailable: boolean
  connectionId?: string
  providerName?: string
}

export type LoginOrMfaResponse = (LoginResponse & { mfaRequired?: false }) | { mfaRequired: true; tempToken: string }

export interface MfaEnrollResponse {
  otpauthUri: string
  secret: string
  recoveryCodes: string[]
}

export interface MfaStatusResponse {
  enrolled: boolean
  enabled: boolean
  lastUsedAt: string | null
}

export const auth = {
  /** DELETE /api/auth/sessions → 204: revoke every session of the signed-in user, this one included. */
  revokeAllSessions: () => request<undefined>('/auth/sessions', { method: 'DELETE' }),
  login: (email: string, password: string) =>
    request<LoginOrMfaResponse>('/auth/login', { method: 'POST', json: { email, password } }),

  ssoDiscover: (email: string) => request<SsoDiscoverResponse>(`/auth/sso/discover?email=${encodeURIComponent(email)}`),

  ssoInitiate: (body: { email?: string; connectionId?: string; organisationId?: string }) =>
    request<{ authorizationUrl: string }>('/auth/sso/initiate', { method: 'POST', json: body }),

  /**
   * Trade the one-time SSO code for a session (shared/contracts/auth.ts). Same
   * origin with credentials so the HttpOnly binding cookie is sent; no Bearer
   * token (there is no session yet).
   */
  ssoExchange: (code: string) =>
    request<LoginResponse & { expiresAt?: string }>(SSO_EXCHANGE_PATH.replace(/^\/api/, ''), {
      method: 'POST',
      json: { code },
      auth: false,
      credentials: 'same-origin',
    }),

  /** What an invitation link is for (public; api/auth/register.ts). */
  lookupInvite: (token: string) => request<InvitationLookup>(`/auth/register?token=${encodeURIComponent(token)}`),

  /** Accept an invitation: creates the account and returns a session. */
  acceptInvite: (data: { token: string; name: string; password: string; consent: true; locale?: 'en' | 'zh' }) =>
    request<LoginResponse>('/auth/register', { method: 'POST', json: data }),

  me: () => request<AuthUser>('/auth/me'),

  // ── Password reset ──
  forgotPassword: (email: string) =>
    request<{ ok: true }>('/auth/forgot-password', { method: 'POST', json: { email } }),

  resetPassword: (token: string, password: string) =>
    request<{ ok: true }>('/auth/reset-password', { method: 'POST', json: { token, password } }),

  // ── TOTP MFA ──
  mfaStatus: () => request<MfaStatusResponse>('/auth/mfa/status'),

  mfaEnroll: () => request<MfaEnrollResponse>('/auth/mfa/enroll', { method: 'POST' }),

  mfaVerifyEnroll: (code: string) =>
    request<{ ok: true }>('/auth/mfa/verify-enroll', { method: 'POST', json: { code } }),

  mfaVerify: (tempToken: string, code: string) =>
    request<LoginResponse & { usedRecoveryCode?: boolean }>('/auth/mfa/verify', {
      method: 'POST',
      json: { tempToken, code },
    }),

  /** The public demo: whether it is open and its personas (public; api/auth/demo.ts). */
  publicDemo: () => request<PublicDemoDto>('/auth/demo', { auth: false }),

  /** Explore the demo as one persona: a 2-hour read-only session. No password involved. */
  demoSignIn: (userId: string) =>
    request<LoginResponse & { expiresAt?: string }>('/auth/demo', {
      method: 'POST',
      json: { userId },
      auth: false,
    }),

  /** Sign-in methods besides e-mail + password this deployment can complete (public). */
  providers: () => request<SignInProvidersDto>('/auth/providers', { auth: false }),

  // ── Phone + SMS code (api/auth/otp.ts) ──
  otpSend: (countryCode: string, phone: string) =>
    request<{ sent: true; resendIn: number; expiresIn: number; demo: boolean; maskedPhone: string }>('/auth/otp', {
      method: 'POST',
      json: { action: 'send', countryCode, phone },
    }),

  otpVerify: (countryCode: string, phone: string, code: string) =>
    request<LoginOrMfaResponse>('/auth/otp', {
      method: 'POST',
      json: { action: 'verify', countryCode, phone, code },
    }),

  mfaDisable: (password: string) => request<{ ok: true }>('/auth/mfa/disable', { method: 'POST', json: { password } }),
}
