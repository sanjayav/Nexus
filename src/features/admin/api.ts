/**
 * Administration: SCIM tokens, programmatic API keys, IM
 * webhooks (DingTalk / Feishu / WeCom), the GDPR data export and the
 * deployment health probe as the System status page reads it.
 */
import { downloadFile, request } from '../../lib/http/client'
import { system } from '../../lib/api/system'

export interface ScimToken {
  id: string
  prefix: string
  defaultRoleSlug: string
  isActive: boolean
  createdAt: string
  lastUsedAt: string | null
}

export interface ScimTokenCreated extends ScimToken {
  token: string
  warning: string
}

export const scim = {
  list: () => request<ScimToken[]>('/admin/scim-tokens'),
  create: (defaultRoleSlug?: string) =>
    request<ScimTokenCreated>('/admin/scim-tokens', {
      method: 'POST',
      body: JSON.stringify({ defaultRoleSlug }),
    }),
  revoke: (id: string) =>
    request<{ ok: boolean }>(`/admin/scim-tokens?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

// ── Programmatic API keys ────────────────
export interface ApiKey {
  id: string
  name: string
  prefix: string
  scopes: string[]
  expiresAt: string | null
  lastUsedAt: string | null
  isActive: boolean
  createdAt: string
}

export interface ApiKeyListResponse {
  standardScopes: string[]
  keys: ApiKey[]
}

export interface ApiKeyCreated {
  token: string
  warning: string
  key: ApiKey
}

export const apiKeys = {
  list: () => request<ApiKeyListResponse>('/admin/api-keys'),
  create: (data: { name: string; scopes: string[]; expiresInDays?: number }) =>
    request<ApiKeyCreated>('/admin/api-keys', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  revoke: (id: string) =>
    request<{ ok: boolean }>(`/admin/api-keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export type ImChannelId = 'dingtalk' | 'feishu' | 'wecom'

export interface OrgWebhook {
  id: string
  channel: ImChannelId
  label: string | null
  /** Masked URL, e.g. "oapi.dingtalk.com/…a1b2" — the real URL is write-only. */
  webhook_hint: string | null
  has_secret: boolean
  enabled: boolean
  /** Notification kinds forwarded; null = all kinds. */
  kinds: string[] | null
  last_test_at: string | null
  last_test_ok: boolean | null
  last_test_error: string | null
  created_at: string
  updated_at: string
}

export interface OrgWebhookInput {
  channel: ImChannelId
  webhook_url: string
  /** DingTalk 加签 / Feishu 签名校验 secret. Not supported for WeCom. */
  secret?: string | null
  label?: string | null
  enabled?: boolean
  kinds?: string[] | null
}

export const orgWebhooks = {
  /** Requires admin.org. `env_fallback_active` = org has no rows and the env-var bots apply. */
  list: () => request<{ channels: OrgWebhook[]; env_fallback_active: boolean }>('/org-webhooks'),
  /** Upsert by channel (one webhook per channel per org). */
  save: (input: OrgWebhookInput) =>
    request<{ channel: OrgWebhook }>('/org-webhooks', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, patch: Partial<Omit<OrgWebhookInput, 'channel'>>) =>
    request<{ channel: OrgWebhook }>(`/org-webhooks?id=${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  remove: (id: string) => request<{ ok: true }>(`/org-webhooks?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  test: (id: string) =>
    request<{ ok: boolean; error?: string }>(`/org-webhooks?action=test&id=${encodeURIComponent(id)}`, {
      method: 'POST',
    }),
}

export const dataExportApi = {
  /** Download the organisation's data export (zip). */
  downloadDataExport: (): Promise<void> =>
    downloadFile('/admin/export', `nexus-export-${Date.now()}.zip`, { timeoutMs: 5 * 60_000 }),
}

// ── System health ───────────────────────────
export const systemHealth = {
  get: () => system.health(),
}
