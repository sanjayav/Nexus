/** Saved filter views per page (api/org saved-view actions). */
import { request } from '../http/client'

export interface SavedView {
  id: string
  page: string
  name: string
  filters: unknown
  is_default: boolean
  is_shared: boolean
  user_id: string
  owned_by_me: boolean
  created_at: string
  updated_at: string
}

function isSavedView(v: unknown): v is SavedView {
  return (
    !!v && typeof v === 'object' && typeof (v as SavedView).id === 'string' && typeof (v as SavedView).name === 'string'
  )
}

export const savedViewsApi = {
  // ── Saved views ──────────────────────────────────────────────
  /** The caller's and shared views for a page; anything but a list (a proxy page, an older API) reads as none. */
  async listSavedViews(page: string): Promise<SavedView[]> {
    const rows = await request<unknown>('/org', { query: { view: 'saved-views', page } })
    return Array.isArray(rows) ? rows.filter(isSavedView) : []
  },
  async saveView(input: {
    page: string
    name: string
    filters: unknown
    is_shared?: boolean
    is_default?: boolean
  }): Promise<SavedView> {
    return request<SavedView>('/org', { method: 'POST', json: { action: 'save-view', ...input } })
  },
  async deleteSavedView(id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'delete-saved-view', id } })
  },
}
