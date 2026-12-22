import { route } from '../../server/http/route.js'
import { runTrialNotices } from '../../server/tenancy/trialNotices.js'

/**
 * Vercel cron (vercel.json "crons", 02:00 UTC) — trial reminders and expiry
 * notices (server/tenancy/trialNotices.ts). Auth 'cron' (Bearer $CRON_SECRET, fails
 * closed). Idempotent per organisation and notice.
 */
export default route({ auth: 'cron' }).on(['GET', 'POST'], {
  handler: async (ctx) => ({ ok: true, ...(await runTrialNotices(ctx.db)) }),
})
