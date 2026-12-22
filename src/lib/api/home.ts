/** Persona home (api/dashboard/home.ts). */
import type { HomeResponse } from '../../../shared/home'
import { request } from '../../lib/http/client'

export const home = {
  get: () => request<HomeResponse>('/dashboard/home'),
  /** 催办: one manual reminder per item per 24 h (429 chase_too_soon otherwise). */
  chase: (id: string) =>
    request<{ ok: true }>('/org', { method: 'POST', body: JSON.stringify({ action: 'chase-assignment', id }) }),
}
