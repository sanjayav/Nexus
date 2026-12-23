/**
 * Branded email templates (server/notify/email.ts): both locales, escaping of every
 * user-supplied value, the brand line, and no pricing or tier names in any
 * client-facing message.
 */
import { describe, it, expect } from 'vitest'
import {
  addressList,
  renderFullPlatformActiveEmail,
  renderRequestReceivedEmail,
  renderSalesAlertEmail,
  renderSignupCodeEmail,
  renderSignupExistingAccountEmail,
  renderTrialNoticeEmail,
  type RenderedEmail,
} from '../../../server/notify/email'

const EVIL = `<script>alert("x")</script> & 'Co'`
const LOCALES = ['en', 'zh'] as const
const ENDS = '2027-03-21T12:00:00.000Z'

function clientMails(locale: 'en' | 'zh'): Array<[string, RenderedEmail]> {
  return [
    ['code', renderSignupCodeEmail(locale, { name: EVIL, company: EVIL, code: '123456', minutes: 15 })],
    [
      'exists',
      renderSignupExistingAccountEmail(locale, {
        name: EVIL,
        signInUrl: 'https://nexus.test/login',
        resetUrl: 'https://nexus.test/forgot-password',
      }),
    ],
    [
      'received',
      renderRequestReceivedEmail(locale, {
        name: EVIL,
        org: EVIL,
        trialEndsAt: ENDS,
        expired: false,
        url: 'https://nexus.test/settings/workspace-access',
      }),
    ],
    [
      'received-expired',
      renderRequestReceivedEmail(locale, {
        name: EVIL,
        org: EVIL,
        trialEndsAt: ENDS,
        expired: true,
        url: 'https://nexus.test/settings/workspace-access',
      }),
    ],
    ...(['d14', 'd7', 'd1', 'expired'] as const).map(
      (kind) =>
        [
          `trial-${kind}`,
          renderTrialNoticeEmail(locale, {
            kind,
            name: EVIL,
            org: EVIL,
            daysLeft: kind === 'd14' ? 14 : kind === 'd7' ? 7 : kind === 'd1' ? 1 : 0,
            trialEndsAt: ENDS,
            requested: false,
            url: 'https://nexus.test/settings/workspace-access',
          }),
        ] as [string, RenderedEmail],
    ),
    ['active', renderFullPlatformActiveEmail(locale, { name: EVIL, org: EVIL, url: 'https://nexus.test' })],
  ]
}

describe('client-facing templates', () => {
  for (const locale of LOCALES) {
    describe(locale, () => {
      for (const [name, mail] of clientMails(locale)) {
        it(`${name}: escapes input, carries the brand line, text alternative and lang`, () => {
          expect(mail.html).not.toContain('<script>')
          expect(mail.html).toContain('&lt;script&gt;')
          expect(mail.subject.length).toBeGreaterThan(5)
          // The text part is plain text: user input appears verbatim, no markup of ours.
          expect(mail.text).not.toMatch(/<(p|a|div|table|h1)\b/i)
          expect(mail.html).toContain(`lang="${locale === 'zh' ? 'zh-CN' : 'en-GB'}"`)
          if (locale === 'en') expect(mail.html).toContain('Nexus · powered by Aeiforo · in partnership with SmartESG')
          else expect(mail.html).toContain('SmartESG')
          expect(mail.text).toMatch(/SmartESG/)
        })
        it(`${name}: names no price, currency or plan tier`, () => {
          const all = `${mail.subject}\n${mail.text}`
          expect(all).not.toMatch(/pric|£|\$|€|¥|USD|GBP|standard|enterprise|标准版|企业版|价格|费用|upgrade/i)
        })
      }
    })
  }

  it('the code email shows the code and its lifetime', () => {
    const en = renderSignupCodeEmail('en', { name: 'Ada', company: 'Acme', code: '042917', minutes: 15 })
    expect(en.subject).toBe('042917 is your Nexus verification code')
    expect(en.text).toContain('15 minutes')
    const zh = renderSignupCodeEmail('zh', { name: '周振华', company: 'Aeiforo', code: '042917', minutes: 15 })
    expect(zh.subject).toBe('Nexus 验证码：042917')
    expect(zh.text).toContain('15 分钟')
    expect(zh.text).toContain('周振华，您好：')
  })

  it('trial reminders: zh says 正式版, links to workspace access, and switch to the "already requested" line', () => {
    const zh = renderTrialNoticeEmail('zh', {
      kind: 'd7',
      name: '王静',
      org: 'Aeiforo',
      daysLeft: 7,
      trialEndsAt: ENDS,
      requested: false,
      url: 'https://nexus.test/settings/workspace-access',
    })
    expect(zh.subject).toBe('您的 Nexus 试用期将在 7 天后结束')
    expect(zh.html).toContain('申请开通正式版')
    expect(zh.html).toContain('https://nexus.test/settings/workspace-access')
    const one = renderTrialNoticeEmail('en', {
      kind: 'd1',
      name: 'A',
      org: 'B',
      daysLeft: 1,
      trialEndsAt: ENDS,
      requested: true,
      url: 'https://nexus.test/x',
    })
    expect(one.subject).toBe('Your Nexus trial ends in 1 day')
    expect(one.html).not.toContain('https://nexus.test/x')
    expect(one.text).toContain('already requested')
  })

  it('a non-http link is rendered inert', () => {
    const m = renderFullPlatformActiveEmail('en', { name: 'A', org: 'B', url: 'javascript:alert(1)' })
    expect(m.html).not.toContain('javascript:')
  })
})

describe('internal sales alert', () => {
  const base = {
    orgName: EVIL,
    orgSlug: 'acme-1a2b3c',
    market: 'cn' as const,
    signupSource: 'self_serve' as const,
    requesterName: EVIL,
    requesterEmail: 'ada@acme.test',
    seats: 40,
    message: `Please call me\n${EVIL}`,
    contactPhone: '+44 20 7946 0000',
    trialStartedAt: '2026-12-21T12:00:00.000Z',
    trialEndsAt: ENDS,
    daysLeft: 12,
    expired: false,
    consoleUrl: 'https://nexus.test/console',
  }
  it('lists the facts sales need, escaped', () => {
    const m = renderSalesAlertEmail('en', base)
    expect(m.html).not.toContain('<script>')
    for (const s of [
      'acme-1a2b3c',
      'ada@acme.test',
      '40',
      '+44 20 7946 0000',
      'Mainland China',
      'Self-serve sign-up',
      '12 days left',
      'https://nexus.test/console',
      'Please call me',
    ]) {
      expect(m.html).toContain(s)
    }
    expect(m.text).toContain('> Please call me')
  })
  it('handles an expired trial and a missing estimate', () => {
    const m = renderSalesAlertEmail('en', { ...base, seats: null, expired: true, daysLeft: 0, message: null })
    expect(m.text).toContain('Trial ended (read-only)')
    expect(m.text).toContain('Estimated users: —')
  })
  it('has a zh rendering', () => {
    expect(renderSalesAlertEmail('zh', base).subject).toContain('正式版开通申请')
  })
})

describe('addressList', () => {
  it('parses comma / semicolon lists, drops junk and duplicates', () => {
    expect(addressList(' Sales@Aeiforo.com, ops@aeiforo.com;sales@aeiforo.com, nope ,')).toEqual([
      'sales@aeiforo.com',
      'ops@aeiforo.com',
    ])
    expect(addressList(undefined)).toEqual([])
  })
})
