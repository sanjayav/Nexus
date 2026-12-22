/**
 * GET /api/connectors/oauth/callback/:provider?code=…&state=…
 *
 * OAuth 2.0 redirect target. Validates the state token (one-shot, expires in
 * 10 minutes), exchanges the auth code for tokens via the adapter's token
 * endpoint, encrypts them at rest, upserts a connector_connections row, then
 * redirects the user back to /data/connectors/:connectionId.
 *
 * Encryption: server/platform/crypto.ts (AES-256-GCM keyed off MFA_ENC_KEY / JWT_SECRET).
 * Never logs the decrypted tokens — only the connection id and provider.
 *
 * Public (the provider redirects the browser here); the one-shot state row
 * is the credential, and only the browser that started the flow (HttpOnly
 * binding cookie from /oauth/start, server/connectors/oauthState.ts) may use it. Every outcome is a redirect to the SPA: failures carry a
 * fixed `?error=<code>` (provider error strings are reduced to their OAuth
 * error code, never echoed). The connection row is written to the
 * organisation's own data region.
 */
import { route } from '../../../../server/http/route.js'
import { log, describeError } from '../../../../server/http/log.js'
import { q, query } from '../../../../server/http/validate.js'
import { getDb, orgRegion } from '../../../../server/platform/db.js'
import { encrypt } from '../../../../server/platform/crypto.js'
import { appBaseUrl } from '../../../../server/platform/appUrl.js'
import { getConnector } from '../../../../server/connectors/registry.js'
import { oauthClient } from '../../../../server/connectors/index.js'
import { oauthStateBound } from '../../../../server/connectors/oauthState.js'
import {
  deleteOAuthState,
  findOAuthState,
  orgRegionOf,
  upsertOAuthConnection,
} from '../../../../server/connectors/repo.js'

interface OAuthTokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
  instance_url?: string
  scope?: string
}

const callbackQuery = query({
  provider: q.string(64).optional(),
  code: q.string(4096).optional(),
  state: q.string(256).optional(),
  error: q.string(256).optional(),
})

/** RFC 6749 §4.1.2.1 error codes are lowercase ASCII; anything else is reported generically. */
const OAUTH_ERROR_CODE = /^[a-z_]{1,64}$/

export default route({ auth: 'public' }).get({
  query: callbackQuery,
  handler: async (ctx) => {
    const appBase = appBaseUrl()
    const fail = (code: string) => ctx.send.redirect(`${appBase}/data/connectors?error=${encodeURIComponent(code)}`)
    const { provider = '', code = '', state = '', error: providerError } = ctx.query

    if (providerError) {
      log.warn('connector_oauth_denied', { requestId: ctx.requestId, provider, error: providerError.slice(0, 64) })
      return fail(OAUTH_ERROR_CODE.test(providerError) ? providerError : 'provider_error')
    }
    if (!code || !state || !provider) return fail('missing_oauth_params')
    if (!oauthStateBound(state, ctx.req.headers.cookie)) return fail('invalid_state')

    const adapter = getConnector(provider)
    const oauth = adapter?.authType === 'oauth2' ? adapter.oauth : undefined
    if (!adapter || !oauth) return fail('unknown_provider')

    const stateRow = await findOAuthState(ctx.db, state, provider)
    if (!stateRow) return fail('invalid_state')
    // One-shot: burn the state before anything else.
    await deleteOAuthState(ctx.db, state)
    if (new Date(stateRow.expires_at) < new Date()) return fail('state_expired')

    const client = oauthClient(oauth)
    if (!client) return fail('server_unconfigured')

    let tokenJson: OAuthTokenResponse
    try {
      const form = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: stateRow.redirect_uri,
        client_id: client.clientId,
        client_secret: client.clientSecret,
      })
      const tokenRes = await fetch(client.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form,
      })
      if (!tokenRes.ok) {
        await tokenRes.body?.cancel().catch(() => undefined)
        log.warn('connector_oauth_exchange_failed', { requestId: ctx.requestId, provider, status: tokenRes.status })
        return fail('token_exchange_failed')
      }
      tokenJson = (await tokenRes.json()) as OAuthTokenResponse
    } catch (err) {
      log.warn('connector_oauth_exchange_error', { requestId: ctx.requestId, provider, ...describeError(err) })
      return fail('token_exchange_failed')
    }

    const accessToken = tokenJson.access_token
    if (!accessToken) return fail('no_access_token')

    const accessEnc = encrypt(accessToken)
    const refreshEnc = tokenJson.refresh_token ? encrypt(tokenJson.refresh_token) : null
    const expiresAt = tokenJson.expires_in ? new Date(Date.now() + tokenJson.expires_in * 1000) : null
    const credsEnc = encrypt(JSON.stringify({})) // OAuth credentials live on the access/refresh columns

    // The connection belongs in the organisation's data region.
    const tenant = getDb(orgRegion(await orgRegionOf(ctx.db, stateRow.org_id)))

    // One live connection per (org, provider); a reconnect refreshes its tokens.
    const connectionId = await upsertOAuthConnection(tenant, {
      orgId: stateRow.org_id,
      provider,
      displayName: adapter.name,
      credentialsEnc: credsEnc,
      accessEnc,
      refreshEnc,
      expiresAt,
      baseUrl: adapter.defaultBaseUrl ?? null,
      instanceUrl: tokenJson.instance_url ?? null,
      scopes: oauth.scopes,
      createdBy: stateRow.user_id,
    })
    if (!connectionId) return fail('upsert_failed')
    return ctx.send.redirect(`${appBase}/data/connectors/${connectionId}?connected=1`)
  },
})
