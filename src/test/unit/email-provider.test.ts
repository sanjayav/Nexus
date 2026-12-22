/**
 * Email provider selection (server/notify/email.ts): SMTP (Microsoft 365) when
 * SMTP_HOST is set, else Resend, else log-only; one reused transporter;
 * STARTTLS required on 587.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const sendMail = vi.fn(async (_m: Record<string, unknown>) => ({ messageId: 'x' }))
const createTransport = vi.fn((_o: Record<string, unknown>) => ({ sendMail }))
vi.mock('nodemailer', () => ({ default: { createTransport: (o: Record<string, unknown>) => createTransport(o) } }))

const M365 = {
  SMTP_HOST: 'smtp.office365.com',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: 'nexus@aeiforo.com',
  SMTP_PASS: 'app-password',
  EMAIL_FROM: 'Nexus <nexus@aeiforo.com>',
}

describe('email provider selection', () => {
  beforeEach(() => {
    sendMail.mockClear()
    createTransport.mockClear()
  })

  it('SMTP wins over Resend; Resend over log-only', async () => {
    const { emailProvider, emailConfigured } = await import('../../../server/notify/email')
    expect(emailProvider({ ...M365, RESEND_API_KEY: 're_x' })).toBe('smtp')
    expect(emailProvider({ RESEND_API_KEY: 're_x' })).toBe('resend')
    expect(emailProvider({})).toBe('log')
    expect(emailConfigured({ SMTP_HOST: '  ' })).toBe(false)
  })

  it('M365 settings: port 587 with STARTTLS required, TLS 1.2+, auth from env, timeouts', async () => {
    const { smtpTransporter } = await import('../../../server/notify/email')
    smtpTransporter(M365)
    expect(createTransport).toHaveBeenCalledTimes(1)
    expect(createTransport.mock.calls[0][0]).toMatchObject({
      host: 'smtp.office365.com',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: 'nexus@aeiforo.com', pass: 'app-password' },
      tls: { minVersion: 'TLSv1.2' },
    })
    expect(createTransport.mock.calls[0][0].connectionTimeout).toBeGreaterThan(0)
  })

  it('implicit TLS when SMTP_SECURE=true', async () => {
    const { smtpSettings } = await import('../../../server/notify/email')
    expect(smtpSettings({ SMTP_HOST: 'h', SMTP_PORT: '465', SMTP_SECURE: 'true' })).toMatchObject({
      port: 465,
      secure: true,
    })
    expect(smtpSettings({ SMTP_HOST: 'h', SMTP_PORT: 'junk' })).toMatchObject({ port: 587, secure: false })
  })

  it('reuses one transporter per instance and rebuilds only when settings change', async () => {
    const { sendEmail } = await import('../../../server/notify/email')
    const env = { ...M365, SMTP_USER: 'reuse@aeiforo.com' }
    await sendEmail({ to: 'a@x.test', subject: 's', html: '<p>h</p>', text: 't' }, env)
    await sendEmail({ to: ['b@x.test', 'c@x.test'], subject: 's2', html: '<p>h</p>', replyTo: 'r@x.test' }, env)
    expect(createTransport).toHaveBeenCalledTimes(1)
    expect(sendMail).toHaveBeenCalledTimes(2)
    expect(sendMail.mock.calls[0][0]).toMatchObject({
      from: 'Nexus <nexus@aeiforo.com>',
      to: ['a@x.test'],
      subject: 's',
    })
    expect(sendMail.mock.calls[1][0]).toMatchObject({ to: ['b@x.test', 'c@x.test'], replyTo: 'r@x.test' })
    await sendEmail({ to: 'a@x.test', subject: 's', html: 'h' }, { ...env, SMTP_PASS: 'rotated' })
    expect(createTransport).toHaveBeenCalledTimes(2)
  })

  it('From defaults to the SMTP mailbox', async () => {
    const { emailFrom } = await import('../../../server/notify/email')
    expect(emailFrom({ SMTP_HOST: 'h', SMTP_USER: 'nexus@aeiforo.com' })).toBe('Nexus <nexus@aeiforo.com>')
  })

  it('an SMTP failure is reported, not thrown', async () => {
    const { sendEmail } = await import('../../../server/notify/email')
    sendMail.mockRejectedValueOnce(
      new Error('535 5.7.139 Authentication unsuccessful, SmtpClientAuthentication is disabled'),
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const r = await sendEmail({ to: 'a@x.test', subject: 's', html: 'h' }, { ...M365, SMTP_USER: 'fail@aeiforo.com' })
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n')
    warn.mockRestore()
    expect(r).toMatchObject({ ok: false, provider: 'smtp', error: 'SMTP send failed' })
    // The server's answer stays in the log, never in the result a caller may show.
    expect(logged).toMatch(/SmtpClientAuthentication/)
  })

  it('log-only sends nothing and says so', async () => {
    const { sendEmail } = await import('../../../server/notify/email')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const r = await sendEmail({ to: 'a@x.test', subject: 's', html: 'h' }, {})
    log.mockRestore()
    expect(r).toEqual({ ok: false, error: 'email_not_configured', provider: 'log' })
    expect(createTransport).not.toHaveBeenCalled()
  })
})
