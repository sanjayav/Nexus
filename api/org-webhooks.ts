import { route, created } from '../server/http/route.js'
import { q, query } from '../server/http/validate.js'
import { httpError } from '../server/http/errors.js'
import { appBaseUrl } from '../server/platform/appUrl.js'
import { audit } from '../server/platform/audit.js'
import { imChannelConfigForOrg } from '../server/notify/channels.js'
import {
  createWebhookSchema,
  updateWebhookSchema,
  listWebhooks,
  upsertWebhook,
  updateWebhook,
  deleteWebhook,
  testWebhook,
  publicWebhook,
} from '../server/notify/webhooks.js'

/**
 * Per-org IM group-bot webhooks (DingTalk / Feishu / WeCom). All routes need
 * permission admin.org. URLs and secrets are write-only: responses carry a
 * masked `webhook_hint` and `has_secret`, never the stored values.
 *
 *   GET    /api/org-webhooks
 *            → { channels: OrgWebhook[], env_fallback_active: boolean }
 *   POST   /api/org-webhooks
 *            { channel, webhook_url, secret?, label?, enabled?, kinds? }
 *            Upsert — one row per (org, channel).                → 201 { channel: OrgWebhook }
 *   PUT    /api/org-webhooks?id=<uuid>
 *            { webhook_url?, secret? (null clears), label?, enabled?, kinds? (null = all) }
 *   DELETE /api/org-webhooks?id=<uuid>                            → { ok: true }
 *   POST   /api/org-webhooks?action=test&id=<uuid>
 *            Sends a test message in the caller's language and records
 *            last_test_at / last_test_ok / last_test_error. → { ok, error? }
 *
 * Once an org has any row, notify() uses only the org's rows; the env vars
 * (NOTIFY_IM_ORG_IDS allow-list) apply only to orgs with no rows.
 */
const byId = query({ id: q.uuid() })
const postQuery = query({ action: q.enum(['test']).optional(), id: q.uuid().optional() })

export default route({ auth: 'session', permission: 'admin.org' })
  .get({
    handler: async (ctx) => {
      const rows = await listWebhooks(ctx.db, ctx.orgId)
      const envActive = rows.length === 0 && Object.keys(imChannelConfigForOrg(ctx.orgId)).length > 0
      return { channels: rows.map(publicWebhook), env_fallback_active: envActive }
    },
  })
  .post({
    query: postQuery,
    handler: async (ctx) => {
      if (ctx.query.action === 'test') {
        const id = ctx.query.id
        if (!id) throw httpError.badRequest('webhook_id_required')
        const r = await testWebhook(ctx.db, ctx.orgId, id, {
          title: ctx.t('notify.webhook_test.subject'),
          body: (channel, org) => ctx.t('notify.webhook_test.body', { channel: ctx.t(`im.channel.${channel}`), org }),
          link: `${appBaseUrl()}/settings`,
          linkLabel: ctx.t('im.link_label'),
        })
        await audit({
          orgId: ctx.orgId,
          userId: ctx.userId,
          action: 'org_webhook.test',
          resourceType: 'org_notify_channel',
          resourceId: id,
          details: { channel: r.channel, ok: r.ok },
          ip: ctx.ip,
        })
        return { ok: r.ok, error: r.error }
      }
      const b = createWebhookSchema.parse(ctx.req.body ?? {})
      const row = await upsertWebhook(ctx.db, ctx.orgId, ctx.principal.sub, b)
      await audit({
        orgId: ctx.orgId,
        userId: ctx.userId,
        action: 'org_webhook.upsert',
        resourceType: 'org_notify_channel',
        resourceId: row.id,
        details: {
          channel: b.channel,
          enabled: b.enabled ?? true,
          has_secret: Boolean(b.secret),
          kinds: b.kinds ?? null,
        },
        ip: ctx.ip,
      })
      return created({ channel: publicWebhook(row) })
    },
  })
  .on(['PUT', 'PATCH'], {
    query: byId,
    body: updateWebhookSchema,
    handler: async (ctx) => {
      const b = ctx.body
      const { before, after } = await updateWebhook(ctx.db, ctx.orgId, ctx.query.id, ctx.principal.sub, b)
      await audit({
        orgId: ctx.orgId,
        userId: ctx.userId,
        action: 'org_webhook.update',
        resourceType: 'org_notify_channel',
        resourceId: ctx.query.id,
        details: {
          channel: before.channel,
          fields: Object.keys(b),
          url_changed: b.webhook_url !== undefined,
          secret_changed: b.secret !== undefined,
        },
        ip: ctx.ip,
      })
      return { channel: publicWebhook(after) }
    },
  })
  .delete({
    query: byId,
    handler: async (ctx) => {
      const channel = await deleteWebhook(ctx.db, ctx.orgId, ctx.query.id)
      await audit({
        orgId: ctx.orgId,
        userId: ctx.userId,
        action: 'org_webhook.delete',
        resourceType: 'org_notify_channel',
        resourceId: ctx.query.id,
        details: { channel },
        ip: ctx.ip,
      })
      return { ok: true }
    },
  })
