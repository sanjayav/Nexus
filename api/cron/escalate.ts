import { route } from '../../server/http/route.js'
import { runEscalation } from '../../server/collection/escalation.js'
import { configuredRegions, getDb } from '../../server/platform/db.js'
import { getStorage } from '../../server/platform/storage.js'
import { sweepUploadIntents, type SweepStats } from '../../server/platform/uploadSweep.js'

/**
 * Vercel cron (vercel.json "crons", 01:00 UTC) — daily housekeeping:
 *   - reminders and escalation (server/collection/escalation.ts; idempotent per day);
 *   - abandoned direct uploads older than 24 h are deleted from storage, in
 *     every configured data region (server/platform/uploadSweep.ts).
 * Vercel sends `Authorization: Bearer $CRON_SECRET` (auth 'cron': anything else
 * is 401; without CRON_SECRET 503 cron_not_configured).
 */
export default route({ auth: 'cron' }).on(['GET', 'POST'], {
  handler: async (ctx) => {
    const escalation = await runEscalation(ctx.db)
    const store = getStorage()
    const uploads: Record<string, SweepStats> = {}
    if (store) {
      for (const region of configuredRegions()) uploads[region] = await sweepUploadIntents(getDb(region), store)
    }
    return { ok: true, ...escalation, uploads }
  },
})
