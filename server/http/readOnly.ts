/**
 * The read-only gate shared by the kernel (server/http/route.ts, step 6) and
 * the mixed public/session routes (server/http/session.ts orgSession):
 *
 *   expired trial  a mutation outside READ_ONLY_ALLOWLIST      → 402 trial_expired { trialEndsAt }
 *   public demo    a mutation outside DEMO_READ_ONLY_ALLOWLIST → 403 demo_read_only
 *
 * Reads always pass. The allow-lists and the reasons live in server/auth/principal.ts.
 */
import type { VercelRequest } from '@vercel/node'
import { allowedWhenReadOnly, type Principal } from '../auth/principal.js'
import type { Locale } from '../i18n/messages.js'
import { httpError, type AppError } from './errors.js'

export function readOnlyRefusal(
  p: Pick<Principal, 'readOnly'>,
  req: Pick<VercelRequest, 'method' | 'url'>,
  locale?: Locale,
): AppError | null {
  const ro = p.readOnly
  if (!ro || allowedWhenReadOnly(req, ro.reason)) return null
  if (ro.reason === 'public_demo') return httpError.forbidden('demo_read_only', { locale })
  return httpError.paymentRequired('trial_expired', { locale, details: { trialEndsAt: ro.trialEndsAt } })
}
