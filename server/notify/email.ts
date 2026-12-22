import { log } from '../http/log.js'
import nodemailer, { type Transporter } from 'nodemailer'
import { escapeHtml as esc } from '../../shared/escape.js'
import { graphSettings, sendViaGraph } from './graphMail.js'
import { t, intlTag, type Locale, type MessageParams } from '../i18n/messages.js'

/**
 * Outgoing email — one sender for every message the server writes
 * (invitations, password reset, notifications, sign-up codes, trial mail and
 * full-platform requests).
 *
 * Provider, first match wins:
 *   0. Graph   when MS_GRAPH_TENANT_ID / MS_GRAPH_CLIENT_ID / MS_GRAPH_CLIENT_SECRET and a
 *              sender (MS_GRAPH_SENDER or EMAIL_FROM) are set — Microsoft 365 through the
 *              Graph API with an Entra app (Mail.Send). Use this when the tenant blocks
 *              SMTP AUTH (Security Defaults). See ./graphMail.ts.
 *   1. SMTP    when SMTP_HOST is set — Microsoft 365: smtp.office365.com, port 587,
 *              SMTP_SECURE=false (STARTTLS is then required), SMTP_USER / SMTP_PASS
 *              of a mailbox with SMTP AUTH enabled. One transporter per instance.
 *   2. Resend  when RESEND_API_KEY is set.
 *   3. log     nothing is sent; the attempt is logged and reported as not sent.
 *              Callers that cannot work without email (sign-up) check
 *              `emailConfigured()` and fail closed in production.
 *
 * EMAIL_FROM is the From header ("Nexus <nexus@aeiforo.com>"). With SMTP it
 * must be the authenticated mailbox or one it may send as; it defaults to
 * SMTP_USER.
 *
 * Client-facing copy never names a price, a currency amount or a plan tier:
 * clients are on the trial or on the full platform. Tier names appear only in
 * the internal sales alert and the operator console.
 */

export interface EmailPayload {
  to: string | string[]
  subject: string
  html: string
  text?: string
  replyTo?: string
}

export type EmailProviderId = 'graph' | 'smtp' | 'resend' | 'log'
type Env = Record<string, string | undefined>

export function emailProvider(env: Env = process.env): EmailProviderId {
  if (graphSettings(env)) return 'graph'
  if (env.SMTP_HOST?.trim()) return 'smtp'
  if (env.RESEND_API_KEY?.trim()) return 'resend'
  return 'log'
}

/** True when mail actually leaves the building. */
export function emailConfigured(env: Env = process.env): boolean {
  return emailProvider(env) !== 'log'
}

export function emailFrom(env: Env = process.env): string {
  const from = env.EMAIL_FROM?.trim()
  if (from) return from
  const provider = emailProvider(env)
  if (provider === 'graph') return `Nexus <${graphSettings(env)?.sender ?? ''}>`
  if (provider === 'smtp' && env.SMTP_USER?.trim()) return `Nexus <${env.SMTP_USER.trim()}>`
  return 'Nexus <notifications@aeiforo.local>'
}

/** Parse a comma / semicolon separated address list (SALES_NOTIFY_EMAIL). */
export function addressList(raw: string | undefined): string[] {
  return [
    ...new Set(
      (raw ?? '')
        .split(/[,;]/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)),
    ),
  ]
}

export interface SmtpSettings {
  host: string
  port: number
  secure: boolean
  user: string | undefined
  pass: string | undefined
}

export function smtpSettings(env: Env = process.env): SmtpSettings {
  const port = Number(env.SMTP_PORT || 587)
  return {
    host: (env.SMTP_HOST ?? '').trim(),
    port: Number.isInteger(port) && port > 0 ? port : 587,
    // Implicit TLS only when asked for (port 465); otherwise STARTTLS is mandatory.
    secure: /^(1|true|yes)$/i.test(env.SMTP_SECURE ?? ''),
    user: env.SMTP_USER?.trim() || undefined,
    pass: env.SMTP_PASS || undefined,
  }
}

let transport: { key: string; transporter: Transporter } | null = null

/** The instance's SMTP transporter, rebuilt only when the settings change. */
export function smtpTransporter(env: Env = process.env): Transporter {
  const s = smtpSettings(env)
  const key = `${s.host}|${s.port}|${s.secure}|${s.user ?? ''}|${s.pass ?? ''}`
  if (transport && transport.key === key) return transport.transporter
  const transporter = nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.secure,
    requireTLS: !s.secure,
    auth: s.user ? { user: s.user, pass: s.pass ?? '' } : undefined,
    tls: { minVersion: 'TLSv1.2' },
    // A serverless function must not hang on a slow relay.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  transport = { key, transporter }
  return transporter
}

function recipients(to: string | string[]): string[] {
  return (Array.isArray(to) ? to : [to]).map((s) => s.trim()).filter(Boolean)
}

export interface SendResult {
  ok: boolean
  error?: string
  provider: EmailProviderId
}

export async function sendEmail(payload: EmailPayload, env: Env = process.env): Promise<SendResult> {
  const provider = emailProvider(env)
  const to = recipients(payload.to)
  if (to.length === 0) return { ok: false, error: 'no recipient', provider }
  const from = emailFrom(env)

  if (provider === 'log') {
    // eslint-disable-next-line no-console
    console.log('[email] (no Graph / SMTP_HOST / RESEND_API_KEY) would send:', payload.subject, '→', to.join(', '))
    return { ok: false, error: 'email_not_configured', provider }
  }

  if (provider === 'graph') {
    const s = graphSettings(env)
    if (!s) return { ok: false, error: 'email_not_configured', provider }
    const r = await sendViaGraph(s, { to, subject: payload.subject, html: payload.html, replyTo: payload.replyTo })
    return r.ok ? { ok: true, provider } : { ok: false, error: r.error, provider }
  }

  if (provider === 'smtp') {
    try {
      await smtpTransporter(env).sendMail({
        from,
        to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        replyTo: payload.replyTo,
      })
      return { ok: true, provider }
    } catch (err: unknown) {
      log.warn('smtp send failed', { err })
      return { ok: false, error: 'SMTP send failed', provider }
    }
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        reply_to: payload.replyTo,
      }),
    })
    if (!res.ok) {
      const body = await res.text()
      log.warn('resend rejected the message', { status: res.status, body: body.slice(0, 200) })
      return { ok: false, error: `Resend HTTP ${res.status}`, provider }
    }
    return { ok: true, provider }
  } catch (err: unknown) {
    log.warn('email provider unreachable', { provider, err })
    return { ok: false, error: 'send failed', provider }
  }
}

// ─── Branded layout ─────────────────────────────────────────────────────

export { esc }

/** Content blocks; every value is plain text and is escaped when rendered. */
export type EmailBlock =
  | { kind: 'p'; text: string }
  | { kind: 'code'; code: string }
  | { kind: 'cta'; label: string; url: string }
  | { kind: 'rows'; rows: Array<[string, string]> }
  | { kind: 'quote'; text: string }
  | { kind: 'note'; text: string }

const BRAND = '#0F7B6F'
const INK = '#0f1419'
const MUTED = '#5b6670'

function fontStack(locale: Locale): string {
  return locale === 'zh'
    ? "-apple-system,system-ui,'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif"
    : "-apple-system,system-ui,'Segoe UI',Roboto,sans-serif"
}

/** Only http(s) links are rendered as links; anything else becomes inert. */
function safeUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : '#'
}

function blockHtml(b: EmailBlock): string {
  switch (b.kind) {
    case 'p':
      return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${INK}">${esc(b.text)}</p>`
    case 'code':
      return `<p style="margin:20px 0;font-size:32px;font-weight:700;letter-spacing:8px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:${INK}">${esc(b.code)}</p>`
    case 'cta':
      return `<p style="margin:24px 0"><a href="${esc(safeUrl(b.url))}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-size:15px;font-weight:600">${esc(b.label)}</a></p>`
    case 'rows':
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:8px 0 18px;font-size:14px">${b.rows
        .map(
          ([k, v]) =>
            `<tr><td style="padding:7px 12px 7px 0;color:${MUTED};vertical-align:top;white-space:nowrap;border-bottom:1px solid #eef1f3">${esc(k)}</td><td style="padding:7px 0;color:${INK};vertical-align:top;border-bottom:1px solid #eef1f3;word-break:break-word">${esc(v)}</td></tr>`,
        )
        .join('')}</table>`
    case 'quote':
      return `<blockquote style="margin:0 0 18px;padding:10px 14px;border-left:3px solid ${BRAND};background:#f4f8f7;color:${INK};font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(b.text)}</blockquote>`
    case 'note':
      return `<p style="margin:0 0 10px;font-size:12px;line-height:1.5;color:${MUTED};word-break:break-word">${esc(b.text)}</p>`
  }
}

function blockText(b: EmailBlock): string {
  switch (b.kind) {
    case 'p':
    case 'note':
      return b.text
    case 'code':
      return b.code
    case 'cta':
      return `${b.label}: ${b.url}`
    case 'rows':
      return b.rows.map(([k, v]) => `${k}: ${v}`).join('\n')
    case 'quote':
      return b.text
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n')
  }
}

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

/** Wrap blocks in the Nexus layout (wordmark header, brand footer). */
export function brandedEmail(locale: Locale, subject: string, heading: string, blocks: EmailBlock[]): RenderedEmail {
  const footer = t(locale, 'email.brand_line')
  const lang = intlTag(locale)
  const html = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f7f8">
  <div lang="${lang}" style="font-family:${fontStack(locale)};max-width:560px;margin:0 auto;padding:28px 16px">
    <div style="font-size:20px;font-weight:700;letter-spacing:-0.3px;color:${INK};margin:0 0 18px">Nexus<span style="color:${BRAND}">.</span></div>
    <div style="background:#ffffff;border:1px solid #e6ebee;border-radius:12px;padding:28px">
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;font-weight:650;color:${INK}">${esc(heading)}</h1>
      ${blocks.map(blockHtml).join('\n      ')}
    </div>
    <p style="margin:18px 0 0;text-align:center;font-size:12px;color:${MUTED}">${esc(footer)}</p>
  </div>
</body></html>`
  const text = [heading, '', ...blocks.map(blockText).flatMap((s) => [s, '']), '—', footer].join('\n')
  return { subject, html, text }
}

const tt = (locale: Locale, key: string, p?: MessageParams) => t(locale, key, p)

function fmtDate(locale: Locale, iso: string | Date): string {
  return new Intl.DateTimeFormat(intlTag(locale), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso))
}

/** Public origin for links in emails. */
export { appBaseUrl } from '../platform/appUrl.js'

/** Where a client sees their trial and requests the full platform. */
export const WORKSPACE_ACCESS_ROUTE = '/settings/workspace-access'

// ─── Templates ──────────────────────────────────────────────────────────

/** Password-reset email in the user's language (api/auth/forgot-password.ts). */
export function renderPasswordResetEmail(
  locale: Locale,
  args: { name: string; resetUrl: string },
): Omit<EmailPayload, 'to'> {
  const p = { name: args.name, url: args.resetUrl }
  const r = brandedEmail(
    locale,
    tt(locale, 'email.password_reset.subject'),
    tt(locale, 'email.password_reset.heading'),
    [
      { kind: 'p', text: tt(locale, 'email.password_reset.greeting', p) },
      { kind: 'p', text: tt(locale, 'email.password_reset.intro') },
      { kind: 'cta', label: tt(locale, 'email.password_reset.cta'), url: args.resetUrl },
      { kind: 'note', text: tt(locale, 'email.password_reset.ignore') },
      { kind: 'note', text: tt(locale, 'email.password_reset.direct_link', p) },
    ],
  )
  return { subject: r.subject, html: r.html, text: tt(locale, 'email.password_reset.text', p) }
}

/** The 6-digit code that confirms a self-serve sign-up. */
export function renderSignupCodeEmail(
  locale: Locale,
  a: { name: string; company: string; code: string; minutes: number },
): RenderedEmail {
  const p = { name: a.name, company: a.company, code: a.code, minutes: a.minutes }
  return brandedEmail(locale, tt(locale, 'email.signup_code.subject', p), tt(locale, 'email.signup_code.heading'), [
    { kind: 'p', text: tt(locale, 'email.signup_code.greeting', p) },
    { kind: 'p', text: tt(locale, 'email.signup_code.intro', p) },
    { kind: 'code', code: a.code },
    { kind: 'note', text: tt(locale, 'email.signup_code.ignore') },
  ])
}

/** Sent instead of a code when the address already has an account (the API answer is the same either way). */
export function renderSignupExistingAccountEmail(
  locale: Locale,
  a: { name: string; signInUrl: string; resetUrl: string },
): RenderedEmail {
  const p = { name: a.name, url: a.resetUrl }
  return brandedEmail(locale, tt(locale, 'email.signup_exists.subject'), tt(locale, 'email.signup_exists.heading'), [
    { kind: 'p', text: tt(locale, 'email.signup_exists.greeting', p) },
    { kind: 'p', text: tt(locale, 'email.signup_exists.intro') },
    { kind: 'cta', label: tt(locale, 'email.signup_exists.cta'), url: a.signInUrl },
    { kind: 'note', text: tt(locale, 'email.signup_exists.reset', p) },
    { kind: 'note', text: tt(locale, 'email.signup_exists.ignore') },
  ])
}

export interface FullPlatformRequestMail {
  orgName: string
  orgSlug: string
  market: 'global' | 'cn'
  signupSource: 'operator' | 'self_serve'
  requesterName: string
  requesterEmail: string
  seats: number | null
  message: string | null
  contactPhone: string | null
  trialStartedAt: string | null
  trialEndsAt: string | null
  daysLeft: number | null
  expired: boolean
  consoleUrl: string
}

/** Internal alert to Aeiforo sales (SALES_NOTIFY_EMAIL). Never sent to a client. */
export function renderSalesAlertEmail(locale: Locale, a: FullPlatformRequestMail): RenderedEmail {
  const p = { org: a.orgName, requester: a.requesterName, email: a.requesterEmail }
  const L = (k: string) => tt(locale, `email.sales_alert.row.${k}`)
  const trialState = a.expired
    ? tt(locale, 'email.sales_alert.trial_expired')
    : a.daysLeft != null
      ? tt(locale, 'email.sales_alert.days_left', { count: a.daysLeft })
      : tt(locale, 'email.sales_alert.no_end')
  const rows: Array<[string, string]> = [
    [L('org'), `${a.orgName} (${a.orgSlug})`],
    [L('requester'), a.requesterName],
    [L('email'), a.requesterEmail],
    [L('phone'), a.contactPhone || '—'],
    [L('seats'), a.seats != null ? String(a.seats) : '—'],
    [L('market'), tt(locale, `market.${a.market}`)],
    [L('source'), tt(locale, `signup_source.${a.signupSource}`)],
    [L('trial_started'), a.trialStartedAt ? fmtDate(locale, a.trialStartedAt) : '—'],
    [L('trial_ends'), a.trialEndsAt ? fmtDate(locale, a.trialEndsAt) : '—'],
    [L('trial_state'), trialState],
  ]
  const blocks: EmailBlock[] = [
    { kind: 'p', text: tt(locale, 'email.sales_alert.intro', p) },
    { kind: 'rows', rows },
  ]
  if (a.message) blocks.push({ kind: 'quote', text: a.message })
  blocks.push({ kind: 'cta', label: tt(locale, 'email.sales_alert.cta'), url: a.consoleUrl })
  return brandedEmail(
    locale,
    tt(locale, 'email.sales_alert.subject', p),
    tt(locale, 'email.sales_alert.heading', p),
    blocks,
  )
}

/** Confirmation to the person who requested the full platform. */
export function renderRequestReceivedEmail(
  locale: Locale,
  a: { name: string; org: string; trialEndsAt: string | null; expired: boolean; url: string },
): RenderedEmail {
  const p = { name: a.name, org: a.org, date: a.trialEndsAt ? fmtDate(locale, a.trialEndsAt) : '' }
  const blocks: EmailBlock[] = [
    { kind: 'p', text: tt(locale, 'email.request_received.greeting', p) },
    { kind: 'p', text: tt(locale, 'email.request_received.intro', p) },
  ]
  if (a.expired) blocks.push({ kind: 'p', text: tt(locale, 'email.request_received.expired_note') })
  else if (a.trialEndsAt) blocks.push({ kind: 'p', text: tt(locale, 'email.request_received.trial_note', p) })
  blocks.push({ kind: 'cta', label: tt(locale, 'email.request_received.cta'), url: a.url })
  return brandedEmail(
    locale,
    tt(locale, 'email.request_received.subject'),
    tt(locale, 'email.request_received.heading'),
    blocks,
  )
}

/** Trial reminders (d14 / d7 / d1) and the expiry notice. */
export function renderTrialNoticeEmail(
  locale: Locale,
  a: {
    kind: 'd14' | 'd7' | 'd1' | 'expired'
    name: string
    org: string
    daysLeft: number
    trialEndsAt: string
    requested: boolean
    url: string
  },
): RenderedEmail {
  const p = { name: a.name, org: a.org, count: a.daysLeft, date: fmtDate(locale, a.trialEndsAt) }
  const greeting: EmailBlock = { kind: 'p', text: tt(locale, 'email.trial.greeting', p) }
  const action: EmailBlock = a.requested
    ? { kind: 'p', text: tt(locale, 'email.trial.already_requested') }
    : { kind: 'cta', label: tt(locale, 'email.trial.cta'), url: a.url }
  if (a.kind === 'expired') {
    return brandedEmail(locale, tt(locale, 'email.trial_expired.subject'), tt(locale, 'email.trial_expired.heading'), [
      greeting,
      { kind: 'p', text: tt(locale, 'email.trial_expired.intro', p) },
      action,
    ])
  }
  return brandedEmail(
    locale,
    tt(locale, 'email.trial_reminder.subject', p),
    tt(locale, 'email.trial_reminder.heading', p),
    [
      greeting,
      { kind: 'p', text: tt(locale, 'email.trial_reminder.intro', p) },
      { kind: 'p', text: tt(locale, 'email.trial_reminder.after') },
      action,
    ],
  )
}

/** The operator turned the full platform on for the organisation. */
export function renderFullPlatformActiveEmail(
  locale: Locale,
  a: { name: string; org: string; url: string },
): RenderedEmail {
  const p = { name: a.name, org: a.org }
  return brandedEmail(
    locale,
    tt(locale, 'email.full_platform_active.subject', p),
    tt(locale, 'email.full_platform_active.heading'),
    [
      { kind: 'p', text: tt(locale, 'email.full_platform_active.greeting', p) },
      { kind: 'p', text: tt(locale, 'email.full_platform_active.intro', p) },
      { kind: 'cta', label: tt(locale, 'email.cta'), url: a.url },
    ],
  )
}
