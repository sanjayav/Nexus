import type { VercelRequest, VercelResponse } from '@vercel/node'
import { timingSafeEqual } from 'node:crypto'
import { getDb } from '../_db.js'
import { runEscalation } from '../_escalation.js'

/**
 * Vercel cron (vercel.json "crons") — daily reminders and escalation.
 * Vercel sends `Authorization: Bearer $CRON_SECRET`; anything else is 401.
 * Without CRON_SECRET configured the endpoint refuses to run (fails closed).
 * Idempotent per day (api/_escalation.ts).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'CRON_SECRET is not configured', code: 'cron_not_configured' })
  const given = Buffer.from(String(req.headers.authorization || ''))
  const want = Buffer.from(`Bearer ${secret}`)
  if (given.length !== want.length || !timingSafeEqual(given, want)) return res.status(401).json({ error: 'Unauthorized' })
  try {
    const stats = await runEscalation(getDb())
    return res.status(200).json({ ok: true, ...stats })
  } catch (err) {
    console.error('[cron escalate]', err)
    return res.status(500).json({ error: 'Escalation run failed' })
  }
}
