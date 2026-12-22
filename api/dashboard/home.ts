import { defineRoute } from '../../server/http/route.js'
import { buildHome } from '../../server/dashboard/home.js'

/**
 * GET /api/dashboard/home — the persona home for the signed-in user
 * (server/dashboard/home.ts). No route-level permission: platform operators
 * get the operator home (tenant counts only); everyone else needs
 * dashboard.view, and every block is gated on its own permission.
 */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  handler: (ctx) => buildHome(ctx),
})
