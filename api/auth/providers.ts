import { defineRoute } from '../../server/http/route.js'
import { smsSender } from '../../server/notify/sms.js'
import type { SignInProvidersDto } from '../../shared/contracts/auth.js'

/**
 * GET /api/auth/providers → { phone }
 *
 * Which sign-in methods besides e-mail + password this deployment can
 * complete, so the sign-in page never offers one that cannot work. `phone`
 * (mobile + SMS code, api/auth/otp.ts) is true when an SMS sender exists: a
 * configured provider, or the demo sender outside production.
 */
export default defineRoute({
  auth: 'public',
  methods: ['GET'],
  handler: (): SignInProvidersDto => ({ phone: smsSender() !== null }),
})
