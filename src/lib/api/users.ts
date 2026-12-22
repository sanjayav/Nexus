/**
 * People and roles: the user directory (api/users), roles and the permission
 * catalogue (api/roles, api/permissions), per-user notification preferences
 * and the user's language (api/user-locale).
 */
import { request } from '../http/client'
import type { AppLocale } from './orgSettings'

// ── Users ─────────────────────────────────
export interface ApiUser {
  id: string
  email: string
  name: string
  avatar_url: string | null
  is_active: boolean
  created_at: string
  last_login: string | null
  roles: { id: string; name: string; slug: string }[]
}

export const users = {
  list: () => request<ApiUser[]>('/users'),

  update: (id: string, data: { name?: string; isActive?: boolean; roleIds?: string[] }) =>
    request<ApiUser>(`/users?id=${encodeURIComponent(id)}`, { method: 'PUT', json: data }),

  deactivate: (id: string) => request<{ ok: boolean }>(`/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // ── Per-user notification preferences (self-edit) ────────────
  preferences: {
    get: () => request<UserPreferences>('/users?action=preferences'),
    update: (patch: Partial<Omit<UserPreferences, 'updated_at'>>) =>
      request<UserPreferences>('/users?action=preferences', {
        method: 'POST',
        json: patch,
      }),
  },
}

export interface UserPreferences {
  email_on_assignment: boolean
  email_on_review_request: boolean
  email_on_anomaly: boolean
  digest_frequency: 'none' | 'daily' | 'weekly'
  updated_at: string | null
}

// ── Roles ─────────────────────────────────
export interface ApiRole {
  id: string
  name: string
  slug: string
  description: string
  is_system: boolean
  created_at: string
  permissions: ApiPermission[]
  userCount: number
}

export interface ApiPermission {
  id: string
  resource: string
  action: string
  description: string
}

export const roles = {
  list: () => request<ApiRole[]>('/roles'),

  create: (data: { name: string; slug: string; description?: string; permissionIds?: string[] }) =>
    request<{ id: string }>('/roles', { method: 'POST', json: data }),

  update: (id: string, data: { name?: string; description?: string; permissionIds?: string[] }) =>
    request<{ ok: boolean }>(`/roles/${id}`, { method: 'PUT', json: data }),

  delete: (id: string) => request<{ ok: boolean }>(`/roles/${id}`, { method: 'DELETE' }),
}

// ── Permissions ───────────────────────────
export const permissions = {
  list: () => request<ApiPermission[]>('/permissions'),
}

export interface UserLocaleResponse {
  /** Stored preference (null = follow browser / org market). */
  locale: AppLocale | null
  /** What the server uses for this user right now. */
  resolved: AppLocale
  supported: AppLocale[]
}

export const userLocale = {
  get: () => request<UserLocaleResponse>('/user-locale'),
  /** Call when the user switches language so emails/notifications follow. */
  set: (locale: AppLocale | null) => request<UserLocaleResponse>('/user-locale', { method: 'PUT', json: { locale } }),
}

/** Map an i18next language ('zh-CN', 'en-GB') to the server locale. */
export function toAppLocale(lng: string | null | undefined): AppLocale {
  if (!lng) return 'en'
  if (lng.startsWith('zh')) return 'zh'
  return 'en'
}
