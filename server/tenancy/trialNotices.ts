/**
 * Daily trial job (Vercel cron /api/cron/trial, or `npm run jobs:trial`).
 *
 *   - For every active tenant on a dated trial, sends the reminder that is due
 *     (14, 7 and 1 days before the end, then "your trial has ended") to the
 *     organisation's admins: a branded email in each admin's language plus an
 *     in-app notification. Only the most urgent due notice is sent, so a job
 *     that missed days sends one notice, not a burst.
 *   - Idempotent: a notice is claimed in `trial_notices` (primary key org +
 *     kind) BEFORE anything is sent, so reruns and overlapping runs never send
 *     it twice. An operator extension clears the org's notices so they re-arm.
 *   - Housekeeping: sign-up attempts older than 7 days are deleted (they hold
 *     a bcrypt hash and personal details of people who never finished).
 */
import type { Sql } from '../platform/db.js'
import { notify } from '../notify/notify.js'
import { resolveRecipientLocale } from './orgSettings.js'
import { WORKSPACE_ACCESS_ROUTE, appBaseUrl, renderTrialNoticeEmail, sendEmail } from '../notify/email.js'
import { orgAdmins } from './fullPlatform.js'
import { TRIAL_NOTICE_KINDS, dueTrialNotice, subscriptionOf, type TrialNoticeKind } from '../../shared/subscription.js'

export interface TrialJobStats {
  checked: number
  notices: Record<TrialNoticeKind, number>
  emailsSent: number
  emailsFailed: number
  purgedSignups: number
}

export async function runTrialNotices(
  sql: Sql,
  opts: { now?: Date; log?: (m: string) => void } = {},
): Promise<TrialJobStats> {
  const now = opts.now ?? new Date()
  const log = opts.log ?? (() => {})
  const stats: TrialJobStats = {
    checked: 0,
    notices: Object.fromEntries(TRIAL_NOTICE_KINDS.map((k) => [k, 0])) as Record<TrialNoticeKind, number>,
    emailsSent: 0,
    emailsFailed: 0,
    purgedSignups: 0,
  }
  const orgs = (await sql`
    SELECT o.id, o.name, o.name_zh, o.plan, o.trial_ends_at,
           EXISTS (SELECT 1 FROM upgrade_requests r WHERE r.org_id = o.id AND r.status IN ('open', 'contacted')) AS requested
    FROM organisations o
    WHERE o.kind = 'tenant' AND o.status = 'active' AND o.plan = 'trial' AND o.trial_ends_at IS NOT NULL
      AND NOT COALESCE((to_jsonb(o)->>'is_public_demo')::boolean, false)
    ORDER BY o.trial_ends_at
  `) as Array<{
    id: string
    name: string
    name_zh: string | null
    plan: string
    trial_ends_at: string | Date
    requested: boolean
  }>

  const base = appBaseUrl()
  for (const o of orgs) {
    stats.checked++
    const sub = subscriptionOf({ plan: o.plan, trialEndsAt: o.trial_ends_at }, now)
    const kind = dueTrialNotice(sub)
    if (!kind || !sub.trialEndsAt) continue
    const claimed = (await sql`
      INSERT INTO trial_notices (org_id, kind) VALUES (${o.id}, ${kind})
      ON CONFLICT (org_id, kind) DO NOTHING RETURNING kind
    `) as Array<{ kind: string }>
    if (!claimed.length) continue
    stats.notices[kind]++
    const daysLeft = sub.daysLeft ?? 0
    for (const admin of await orgAdmins(sql, o.id)) {
      const locale = await resolveRecipientLocale(sql, { orgId: o.id, userId: admin.id })
      const mail = renderTrialNoticeEmail(locale, {
        kind,
        name: admin.name,
        org: locale === 'zh' && o.name_zh ? o.name_zh : o.name,
        daysLeft,
        trialEndsAt: sub.trialEndsAt,
        requested: o.requested === true,
        url: `${base}${WORKSPACE_ACCESS_ROUTE}`,
      })
      const sent = await sendEmail({ to: admin.email, ...mail })
      if (sent.ok) stats.emailsSent++
      else stats.emailsFailed++
      await notify(
        {
          orgId: o.id,
          userId: admin.id,
          toEmail: null,
          kind: kind === 'expired' ? 'trial_expired' : 'trial_reminder',
          subject: kind === 'expired' ? 'Your trial has ended' : 'Trial ending soon',
          message:
            kind === 'expired'
              ? { key: 'notify.trial_expired' }
              : { key: 'notify.trial_reminder', params: { count: daysLeft } },
          route: WORKSPACE_ACCESS_ROUTE,
        },
        { sql },
      ).catch(() => {
        /* in-app row is best-effort */
      })
    }
    log(`${o.name}: ${kind} (${daysLeft} days left)`)
  }

  const purged = (await sql`
    DELETE FROM signup_verifications WHERE created_at < now() - interval '7 days' RETURNING id
  `) as unknown[]
  stats.purgedSignups = purged.length
  return stats
}
