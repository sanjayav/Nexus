import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDb } from '../_db.js'
import { verifyToken, cors } from '../_auth.js'
import { loadSessionUser } from '../_session.js'

/**
 * GET /api/auth/me — the session payload (see api/_session.ts). The SPA derives
 * every permission decision from `permissions` here; an empty list means no access.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  try {
    const user = await loadSessionUser(getDb(), token.sub)
    if (!user) return res.status(404).json({ error: 'User not found' })
    return res.status(200).json(user)
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[auth/me]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Could not load session' })
  }
}
