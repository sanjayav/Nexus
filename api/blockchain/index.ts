/**
 * /api/blockchain — the organisation's hash-chained ledger, per-value audit
 * trails and OpenTimestamps anchors of the chain tip. Views and actions:
 * server/ledger/blockchain.ts. Signed-in members only (session JWT, no API keys);
 * anchoring needs reports.publish.
 *
 *   GET  ?view=trail | hash | verify | anchors | anchor-receipt   (no view: ledger records)
 *   POST { action: 'anchor-tip' | 'emit', … }                      (no action: append a record)
 */
import { route } from '../../server/http/route.js'
import { dispatch } from '../../server/http/registry.js'
import { ledgerActions, ledgerViews } from '../../server/ledger/blockchain.js'

const named = (input: unknown, key: 'view' | 'action', fallback: string): Record<string, unknown> => {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const value = Array.isArray(raw[key]) ? (raw[key] as unknown[])[0] : raw[key]
  return { ...raw, [key]: typeof value === 'string' && value ? value : fallback }
}

export default route({ auth: 'session' })
  .get({
    apiKeys: false,
    handler: (ctx) => dispatch(ledgerViews, ctx, named(ctx.req.query, 'view', 'records'), 'view'),
  })
  .post({
    apiKeys: false,
    handler: (ctx) => dispatch(ledgerActions, ctx, named(ctx.req.body, 'action', 'create-record'), 'action'),
  })
