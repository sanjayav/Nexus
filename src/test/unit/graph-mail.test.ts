/**
 * Microsoft Graph mail (server/notify/graphMail.ts): chosen first when the
 * Entra app is configured, sends as the EMAIL_FROM mailbox, caches the token,
 * and reports failures without throwing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const GRAPH = {
  MS_GRAPH_TENANT_ID: 'tenant-1',
  MS_GRAPH_CLIENT_ID: 'client-1',
  MS_GRAPH_CLIENT_SECRET: 'secret-1',
  EMAIL_FROM: 'Nexus <info@aeiforo.co.uk>',
}

type Call = { url: string; init: RequestInit }

function mockFetch(responses: Array<{ status: number; body?: unknown }>): Call[] {
  const calls: Call[] = []
  let i = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      const r = responses[Math.min(i++, responses.length - 1)] ?? { status: 500 }
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status })
    }),
  )
  return calls
}

const TOKEN = { status: 200, body: { access_token: 'tok-1', expires_in: 3600 } }

describe('Graph mail', () => {
  beforeEach(async () => {
    const { resetGraphTokenCache } = await import('../../../server/notify/graphMail')
    resetGraphTokenCache()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is selected first when fully configured, and needs a sender', async () => {
    const { emailProvider, emailFrom } = await import('../../../server/notify/email')
    expect(emailProvider({ ...GRAPH, SMTP_HOST: 'smtp.office365.com' })).toBe('graph')
    expect(emailProvider({ ...GRAPH, EMAIL_FROM: '' })).toBe('log')
    expect(emailProvider({ ...GRAPH, EMAIL_FROM: '', MS_GRAPH_SENDER: 'info@aeiforo.co.uk' })).toBe('graph')
    expect(emailProvider({ ...GRAPH, MS_GRAPH_CLIENT_SECRET: ' ' })).toBe('log')
    expect(emailFrom({ ...GRAPH, EMAIL_FROM: '', MS_GRAPH_SENDER: 'info@aeiforo.co.uk' })).toBe(
      'Nexus <info@aeiforo.co.uk>',
    )
  })

  it('takes the address out of a display-name From header', async () => {
    const { addressOf } = await import('../../../server/notify/graphMail')
    expect(addressOf('Nexus <info@aeiforo.co.uk>')).toBe('info@aeiforo.co.uk')
    expect(addressOf('info@aeiforo.co.uk')).toBe('info@aeiforo.co.uk')
    expect(addressOf('Nexus')).toBe('')
  })

  it('gets a client-credentials token, sends as the mailbox, and reuses the token', async () => {
    const calls = mockFetch([TOKEN, { status: 202 }, { status: 202 }])
    const { sendEmail } = await import('../../../server/notify/email')
    const mail = { to: ['a@client.example'], subject: 'Hi', html: '<p>x</p>', replyTo: 'r@aeiforo.co.uk' }

    expect(await sendEmail(mail, GRAPH)).toEqual({ ok: true, provider: 'graph' })
    expect(await sendEmail(mail, GRAPH)).toEqual({ ok: true, provider: 'graph' })

    expect(calls).toHaveLength(3) // one token, two sends
    expect(calls[0]?.url).toBe('https://login.microsoftonline.com/tenant-1/oauth2/v2.0/token')
    const form = new URLSearchParams(calls[0]?.init.body as URLSearchParams)
    expect(form.get('grant_type')).toBe('client_credentials')
    expect(form.get('scope')).toBe('https://graph.microsoft.com/.default')

    expect(calls[1]?.url).toBe('https://graph.microsoft.com/v1.0/users/info%40aeiforo.co.uk/sendMail')
    expect((calls[1]?.init.headers as Record<string, string>).Authorization).toBe('Bearer tok-1')
    const sent = JSON.parse(calls[1]?.init.body as string) as {
      message: { subject: string; toRecipients: unknown[]; replyTo: unknown[]; body: { contentType: string } }
      saveToSentItems: boolean
    }
    expect(sent.message.subject).toBe('Hi')
    expect(sent.message.body.contentType).toBe('HTML')
    expect(sent.message.toRecipients).toEqual([{ emailAddress: { address: 'a@client.example' } }])
    expect(sent.message.replyTo).toEqual([{ emailAddress: { address: 'r@aeiforo.co.uk' } }])
    expect(sent.saveToSentItems).toBe(false)
  })

  it('reports a refused token or send as not sent, without throwing', async () => {
    const { sendEmail } = await import('../../../server/notify/email')
    mockFetch([{ status: 401, body: { error: 'invalid_client' } }])
    expect(await sendEmail({ to: 'a@x.example', subject: 's', html: 'h' }, GRAPH)).toMatchObject({
      ok: false,
      provider: 'graph',
    })
    mockFetch([TOKEN, { status: 403, body: { error: { code: 'ErrorAccessDenied' } } }])
    expect(await sendEmail({ to: 'a@x.example', subject: 's', html: 'h' }, GRAPH)).toEqual({
      ok: false,
      provider: 'graph',
      error: 'Graph HTTP 403',
    })
  })
})
