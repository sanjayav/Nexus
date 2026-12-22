/**
 * Admin feature — query keys and hooks over ./api. Pages in this feature read
 * server state only through these hooks (conventions: src/lib/queries/index.ts).
 */
import { useCallback, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { auth as authApi, type MfaStatusResponse } from '../../lib/api/auth'
import { orgSettings, type OrgSettingsPatch, type OrgSettingsResponse } from '../../lib/api/orgSettings'
import { userLocale, users as usersApi, type UserLocaleResponse, type UserPreferences } from '../../lib/api/users'
import { queryKeys } from '../../lib/queries'
import {
  apiKeys,
  dataExportApi,
  orgWebhooks,
  scim,
  systemHealth,
  type ApiKey,
  type ApiKeyListResponse,
  type OrgWebhook,
  type OrgWebhookInput,
  type ScimToken,
} from './api'
import { clearUiLanguagePreference, USER_LOCALE_EVENT } from './settings/languagePreference'

export const scimKeys = {
  all: ['scim-tokens'] as const,
  list: () => ['scim-tokens', 'list'] as const,
}

export const apiKeyKeys = {
  all: ['api-keys'] as const,
  list: () => ['api-keys', 'list'] as const,
}

// ── SCIM tokens ─────────────────────────────────────────────────────────────

export function useScimTokens() {
  return useQuery({ queryKey: scimKeys.list(), queryFn: () => scim.list() })
}

export function useCreateScimToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (defaultRole: string) => scim.create(defaultRole),
    onSuccess: () => qc.invalidateQueries({ queryKey: scimKeys.all }),
  })
}

export function useRevokeScimToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => scim.revoke(id),
    onSuccess: (_res, id) => {
      // Show the revoked state at once; the refetch confirms it.
      qc.setQueryData<ScimToken[]>(scimKeys.list(), (prev) =>
        prev?.map((x) => (x.id === id ? { ...x, isActive: false } : x)),
      )
      return qc.invalidateQueries({ queryKey: scimKeys.all })
    },
  })
}

// ── API keys ────────────────────────────────────────────────────────────────

export function useApiKeys() {
  return useQuery({ queryKey: apiKeyKeys.list(), queryFn: () => apiKeys.list() })
}

export function useCreateApiKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: apiKeys.create,
    onSuccess: () => qc.invalidateQueries({ queryKey: apiKeyKeys.all }),
  })
}

export function useRevokeApiKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiKeys.revoke(id),
    onSuccess: (_res, id) => {
      qc.setQueryData<ApiKeyListResponse>(
        apiKeyKeys.list(),
        (prev) =>
          prev && {
            ...prev,
            keys: prev.keys.map((x: ApiKey) => (x.id === id ? { ...x, isActive: false } : x)),
          },
      )
      return qc.invalidateQueries({ queryKey: apiKeyKeys.all })
    },
  })
}

// ── System health ───────────────────────────────────────────────────────────

export const healthKeys = {
  all: ['system-health'] as const,
  probe: () => ['system-health', 'probe'] as const,
}

/** The deployment probe, re-checked every 30 s while the page is open. */
export function useSystemHealth() {
  return useQuery({
    queryKey: healthKeys.probe(),
    queryFn: () => systemHealth.get(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  })
}

// ── Settings ────────────────────────────────────────────────────────────────

export const settingsKeys = {
  all: ['settings'] as const,
  mfa: () => ['settings', 'mfa'] as const,
  userLocale: () => ['settings', 'user-locale'] as const,
  emailPrefs: () => ['settings', 'email-prefs'] as const,
  webhooks: () => ['settings', 'webhooks'] as const,
}

/** Two-factor status for the signed-in user (the Security tab's attention dot). */
export function useMfaStatus() {
  return useQuery({ queryKey: settingsKeys.mfa(), queryFn: () => authApi.mfaStatus(), select: (s) => s.enabled })
}

/** Workspace settings write. The response is the new state, shared app-wide via queryKeys.org.settings(). */
export function useUpdateOrgSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: OrgSettingsPatch) => orgSettings.update(patch),
    onSuccess: (res) => {
      qc.setQueryData<OrgSettingsResponse>(queryKeys.org.settings(), res)
      return qc.invalidateQueries({ queryKey: queryKeys.org.enabledFrameworks() })
    },
  })
}

/**
 * The user's saved language on the server. The TopBar switcher saves through
 * setUiLanguage(), which announces the new value; this cache follows it.
 */
export function useUserLocale() {
  const qc = useQueryClient()
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<UserLocaleResponse | undefined>).detail
      if (detail) qc.setQueryData(settingsKeys.userLocale(), detail)
    }
    window.addEventListener(USER_LOCALE_EVENT, onChange)
    return () => window.removeEventListener(USER_LOCALE_EVENT, onChange)
  }, [qc])
  return useQuery({ queryKey: settingsKeys.userLocale(), queryFn: () => userLocale.get() })
}

export function useClearUserLocale() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => clearUiLanguagePreference(),
    onSuccess: (res) => qc.setQueryData(settingsKeys.userLocale(), res),
  })
}

type EmailPrefsPatch = Partial<Omit<UserPreferences, 'updated_at'>>

export function useEmailPrefs() {
  return useQuery({ queryKey: settingsKeys.emailPrefs(), queryFn: () => usersApi.preferences.get() })
}

/** Saves one preference at a time: shown at once, rolled back if the server refuses. */
export function useUpdateEmailPrefs() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: EmailPrefsPatch) => usersApi.preferences.update(patch),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: settingsKeys.emailPrefs() })
      const before = qc.getQueryData<UserPreferences>(settingsKeys.emailPrefs())
      if (before) qc.setQueryData<UserPreferences>(settingsKeys.emailPrefs(), { ...before, ...patch })
      return { before }
    },
    onError: (_e, _patch, ctx) => {
      if (ctx?.before) qc.setQueryData(settingsKeys.emailPrefs(), ctx.before)
    },
    onSuccess: (res) => qc.setQueryData(settingsKeys.emailPrefs(), res),
  })
}

export function useDataExport() {
  return useMutation({ mutationFn: () => dataExportApi.downloadDataExport() })
}

// ── Team channels (IM webhooks) ─────────────────────────────────────────────

type WebhookList = { channels: OrgWebhook[]; env_fallback_active: boolean }

const replaceChannel = (prev: WebhookList | undefined, row: OrgWebhook): WebhookList | undefined =>
  prev && { ...prev, channels: [...prev.channels.filter((c) => c.channel !== row.channel), row] }

export function useOrgWebhooks(enabled = true) {
  return useQuery({ queryKey: settingsKeys.webhooks(), queryFn: () => orgWebhooks.list(), enabled })
}

/** Connect a channel (one webhook per channel) or update an existing one. */
export function useSaveOrgWebhook() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; patch: Partial<Omit<OrgWebhookInput, 'channel'>> } | { input: OrgWebhookInput }) =>
      'id' in v ? orgWebhooks.update(v.id, v.patch) : orgWebhooks.save(v.input),
    onSuccess: (res) =>
      qc.setQueryData<WebhookList>(settingsKeys.webhooks(), (prev) => replaceChannel(prev, res.channel)),
  })
}

/** Pause or resume a channel; the switch flips at once and rolls back on failure. */
export function useToggleOrgWebhook() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { row: OrgWebhook; enabled: boolean }) => orgWebhooks.update(v.row.id, { enabled: v.enabled }),
    onMutate: ({ row, enabled }) => {
      qc.setQueryData<WebhookList>(settingsKeys.webhooks(), (prev) => replaceChannel(prev, { ...row, enabled }))
      return { row }
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData<WebhookList>(settingsKeys.webhooks(), (prev) => replaceChannel(prev, ctx.row))
    },
    onSuccess: (res) =>
      qc.setQueryData<WebhookList>(settingsKeys.webhooks(), (prev) => replaceChannel(prev, res.channel)),
  })
}

export function useRemoveOrgWebhook() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (row: OrgWebhook) => orgWebhooks.remove(row.id),
    onSuccess: (_res, row) =>
      qc.setQueryData<WebhookList>(
        settingsKeys.webhooks(),
        (prev) => prev && { ...prev, channels: prev.channels.filter((c) => c.id !== row.id) },
      ),
  })
}

/** Send a test message; the card's "last test" line reflects the result. */
export function useTestOrgWebhook() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (row: OrgWebhook) => orgWebhooks.test(row.id),
    onSuccess: (res, row) =>
      qc.setQueryData<WebhookList>(settingsKeys.webhooks(), (prev) =>
        replaceChannel(prev, {
          ...row,
          last_test_at: new Date().toISOString(),
          last_test_ok: res.ok,
          last_test_error: res.ok ? null : (res.error ?? null),
        }),
      ),
  })
}

/** MfaSection reports enrolment changes; keep the Security tab's attention dot in step. */
export function useSetMfaStatus() {
  const qc = useQueryClient()
  return useCallback(
    (enabled: boolean | null) => {
      if (enabled === null) return
      qc.setQueryData<MfaStatusResponse>(settingsKeys.mfa(), (prev) => ({
        enrolled: enabled,
        lastUsedAt: null,
        ...prev,
        enabled,
      }))
    },
    [qc],
  )
}
