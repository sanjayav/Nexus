import { log } from '../http/log.js'

/**
 * Microsoft Graph mail: sends as a Microsoft 365 mailbox with an Entra app
 * registration (client credentials, application permission Mail.Send, admin
 * consent). Works when the tenant blocks SMTP AUTH (Security Defaults), and no
 * mailbox password is ever stored.
 *
 *   MS_GRAPH_TENANT_ID      Directory (tenant) ID
 *   MS_GRAPH_CLIENT_ID      Application (client) ID
 *   MS_GRAPH_CLIENT_SECRET  client secret value
 *   MS_GRAPH_SENDER         mailbox to send as; defaults to the address in EMAIL_FROM
 *
 * Limit the app to that one mailbox with an Exchange application access policy
 * (README §13 A). Tokens are cached per instance until shortly before expiry.
 */

type Env = Record<string, string | undefined>

export interface GraphSettings {
  tenantId: string
  clientId: string
  clientSecret: string
  sender: string
}

/** The address inside `Name <addr>`, or the string itself when it is a bare address. */
export function addressOf(from: string | undefined): string {
  const s = (from ?? '').trim()
  const m = /<([^<>\s]+@[^<>\s]+)>/.exec(s)
  if (m?.[1]) return m[1]
  return /^[^\s<>]+@[^\s<>]+$/.test(s) ? s : ''
}

export function graphSettings(env: Env = process.env): GraphSettings | null {
  const tenantId = env.MS_GRAPH_TENANT_ID?.trim() ?? ''
  const clientId = env.MS_GRAPH_CLIENT_ID?.trim() ?? ''
  const clientSecret = env.MS_GRAPH_CLIENT_SECRET?.trim() ?? ''
  const sender = env.MS_GRAPH_SENDER?.trim() || addressOf(env.EMAIL_FROM)
  if (!tenantId || !clientId || !clientSecret || !sender) return null
  return { tenantId, clientId, clientSecret, sender }
}

let cached: { key: string; token: string; expiresAt: number } | null = null

/** For tests: forget the cached token. */
export function resetGraphTokenCache(): void {
  cached = null
}

async function accessToken(s: GraphSettings): Promise<string> {
  const key = `${s.tenantId}:${s.clientId}`
  if (cached && cached.key === key && cached.expiresAt > Date.now() + 60_000) return cached.token
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(s.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: s.clientId,
      client_secret: s.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(10_000),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !body.access_token) {
    throw new Error(`graph token HTTP ${res.status}${body.error ? ` ${body.error}` : ''}`)
  }
  cached = { key, token: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 }
  return body.access_token
}

export interface GraphMessage {
  to: string[]
  subject: string
  html: string
  replyTo?: string
}

/** Sends one message. Resolves `{ ok: false }` on any failure; never throws. */
export async function sendViaGraph(
  s: GraphSettings,
  m: GraphMessage,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const token = await accessToken(s)
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(s.sender)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: m.subject,
          body: { contentType: 'HTML', content: m.html },
          toRecipients: m.to.map((address) => ({ emailAddress: { address } })),
          ...(m.replyTo ? { replyTo: [{ emailAddress: { address: m.replyTo } }] } : {}),
        },
        saveToSentItems: false,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status === 401) resetGraphTokenCache()
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      log.warn('graph sendMail rejected the message', { status: res.status, body: text.slice(0, 200) })
      return { ok: false, error: `Graph HTTP ${res.status}` }
    }
    return { ok: true }
  } catch (err: unknown) {
    log.warn('graph mail failed', { err })
    return { ok: false, error: 'Graph send failed' }
  }
}
