/**
 * GET /api/connectors/connections
 *
 * Returns the org's connector connections WITHOUT decrypted credentials.
 * Drives both the Connectors landing page (shows live integrations alongside
 * the CSV templates) and the per-connector detail page.
 *
 * Encrypted token columns are explicitly excluded from the SELECT — even if
 * a logged-in user has elevated permissions, the API contract is "tokens
 * live behind the sync endpoint".
 *
 * Connection-form labels, field descriptions and mapping notes come in the
 * caller's locale; name/nameZh and description/descriptionZh carry both.
 */
import { defineRoute } from '../../server/http/route.js'
import { listConnectors } from '../../server/connectors/registry.js'
import { listConnections } from '../../server/connectors/repo.js'
import { oauthClient, type ApiKeyField, type FieldMapping } from '../../server/connectors/index.js'

const localField =
  (zh: boolean) =>
  ({ labelZh, descriptionZh, ...f }: ApiKeyField) => ({
    ...f,
    label: (zh && labelZh) || f.label,
    ...(f.description === undefined ? {} : { description: (zh && descriptionZh) || f.description }),
  })
const localMapping =
  (zh: boolean) =>
  ({ notesZh, ...m }: FieldMapping) => ({
    ...m,
    ...(m.notes === undefined ? {} : { notes: (zh && notesZh) || m.notes }),
  })

export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'data.view',
  handler: async (ctx) => {
    const rows = await listConnections(ctx.sql, ctx.orgId)
    const zh = ctx.locale === 'zh'

    // Every implemented adapter; the page offers "Connect" only where the
    // server can start the OAuth flow, and uses the rest to label connections.
    const adapters = listConnectors().map((a) => ({
      id: a.id,
      name: a.name,
      nameZh: a.nameZh ?? null,
      descriptionZh: a.descriptionZh ?? null,
      category: a.category,
      description: a.description,
      iconKey: a.iconKey,
      authType: a.authType,
      fieldMappings: a.fieldMappings.map(localMapping(zh)),
      defaultBaseUrl: a.defaultBaseUrl ?? null,
      docsUrl: a.docsUrl ?? null,
      apiKeyFields: a.apiKeyFields?.map(localField(zh)) ?? null,
      /** Whether the server has the env vars necessary to start an OAuth flow. */
      serverConfigured: a.authType === 'oauth2' ? oauthClient(a.oauth) !== null : true,
    }))

    return { connections: rows, adapters }
  },
})
