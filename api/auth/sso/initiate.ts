import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { email, uuid } from '../../../server/http/validate.js'
import {
  connectionForDomain,
  connectionForOrg,
  emailDomain,
  newSsoState,
  requireSso,
  ssoRedirectUri,
} from '../../../server/auth/sso.js'
import { stateCookie } from '../../../server/auth/ssoExchange.js'

/**
 * POST /api/auth/sso/initiate {email? | organisationId? | connectionId?} → { authorizationUrl }
 *
 * Resolves the WorkOS connection (explicit id, then the email's domain, then
 * the organisation) and returns the IdP authorisation URL with a signed state,
 * bound to this browser by an HttpOnly nonce cookie (Path=/api/auth/sso).
 * 400 sso_connection_not_found · 503 sso_not_configured · 429 rate_limited (5 / 10 min per IP).
 */
export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body: z.object({
    email: email.optional(),
    organisationId: uuid.optional(),
    connectionId: z.string().max(200).optional(),
  }),
  rateLimit: (ctx) => ({ key: `sso-initiate:${ctx.ip}`, windowSeconds: 600, max: 5 }),
  handler: async (ctx) => {
    const { workos, clientId } = requireSso()
    const body = ctx.body
    let connectionId = body.connectionId
    const domain = emailDomain(body.email ?? '')
    if (!connectionId && domain) connectionId = (await connectionForDomain(ctx.db, domain))?.connectionId
    if (!connectionId && body.organisationId)
      connectionId = (await connectionForOrg(ctx.db, body.organisationId))?.connectionId
    if (!connectionId) throw httpError.badRequest('sso_connection_not_found')

    const { state, nonce } = await newSsoState(connectionId)
    const authorizationUrl = workos.sso.getAuthorizationUrl({
      connection: connectionId,
      clientId,
      redirectUri: ssoRedirectUri(),
      state,
    })
    ctx.header('Set-Cookie', stateCookie(nonce))
    ctx.header('Cache-Control', 'no-store')
    return { authorizationUrl }
  },
})
