/**
 * POST /api/connectors/oauth/start
 *
 * Body: { provider: string, displayName?: string, baseUrl?: string }
 * Returns: { authorizationUrl: string, state: string }
 *
 * Generates a single-use CSRF state token, persists it in oauth_state with a
 * 10-minute TTL, and asks the connector adapter to build the provider-specific
 * authorize URL. The redirect_uri is computed from appBaseUrl() so callers
 * don't need to know it. Gated `data.upload`.
 *
 * 404 `connector_not_available` for an unknown or coming-soon provider,
 * 400 `connector_not_oauth` for credential-based connectors, 503
 * `connector_oauth_not_configured` when the deployment lacks the provider's
 * OAuth client (the variable names are logged, not returned).
 */
import crypto from 'crypto'
import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { AppError, httpError } from '../../../server/http/errors.js'
import { appBaseUrl } from '../../../server/platform/appUrl.js'
import { getConnector } from '../../../server/connectors/registry.js'
import { oauthClient } from '../../../server/connectors/index.js'
import { oauthStateCookie } from '../../../server/connectors/oauthState.js'
import { saveOAuthState } from '../../../server/connectors/repo.js'

const body = z.object({
  provider: z.string().min(1).max(64),
  displayName: z.string().max(128).optional(),
  baseUrl: z.string().url().max(512).optional(),
})

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'data.upload',
  // A browser flow: the callback creates the connection on behalf of a person.
  apiKeys: false,
  body,
  handler: async (ctx) => {
    const { provider, baseUrl } = ctx.body
    const adapter = getConnector(provider)
    if (!adapter) throw httpError.notFound('connector_not_available', { params: { provider } })
    if (adapter.authType !== 'oauth2') {
      throw httpError.badRequest('connector_not_oauth', {
        params: { provider: adapter.name },
        details: { authType: adapter.authType },
      })
    }
    const oauth = adapter.oauth
    const client = oauthClient(oauth)
    if (!oauth || !client) {
      throw new AppError(503, 'connector_oauth_not_configured', {
        log: oauth
          ? `${[oauth.clientIdEnv, oauth.clientSecretEnv, oauth.baseUrlEnv].filter(Boolean).join(' / ')} not configured`
          : `${provider} adapter has no OAuth config`,
      })
    }

    const redirectUri = `${appBaseUrl()}/api/connectors/oauth/callback/${provider}`

    // Single-use CSRF state on the control plane: the public callback reads
    // it before it knows the organisation (and so its data region).
    const state = crypto.randomBytes(24).toString('hex')
    await saveOAuthState(ctx.db, { state, orgId: ctx.orgId, userId: ctx.principal.sub, provider, redirectUri })

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: client.clientId,
      redirect_uri: redirectUri,
      scope: oauth.scopes.join(' '),
      state,
      access_type: 'offline', // GCP refresh tokens require this
      prompt: 'consent',
    })
    const authorizationUrl = `${client.authorizationUrl}?${params.toString()}`
    // Only this browser may complete the flow (server/connectors/oauthState.ts).
    ctx.header('Set-Cookie', oauthStateCookie(state))
    ctx.header('Cache-Control', 'no-store')
    return { authorizationUrl, state, baseUrl: baseUrl ?? null }
  },
})
