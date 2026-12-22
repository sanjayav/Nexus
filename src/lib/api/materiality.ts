/** Material topics and the double-materiality verdict (api/org material-topic actions). */
import { request } from '../http/client'

export interface MaterialTopic {
  id: string
  framework_id: string
  topic_name: string
  topic_category: string | null
  linked_gri_codes: string[]
  impact_score: number | null
  financial_score: number | null
  dma_status: 'identified' | 'assessed' | 'material' | 'not_material' | 'pending_review'
  rationale: string | null
  owner_email: string | null
  assessed_at: string | null
  created_at: string
}

export const materialityApi = {
  // ── Material topics / DMA ─────────────────────────────
  async listMaterialTopics(): Promise<MaterialTopic[]> {
    return request<MaterialTopic[]>('/org?view=material-topics')
  },
  async upsertMaterialTopic(data: Partial<MaterialTopic> & Pick<MaterialTopic, 'topic_name'>): Promise<{ id: string }> {
    return request('/org', { method: 'POST', json: { action: 'upsert-material-topic', ...data } })
  },
  async removeMaterialTopic(id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'remove-material-topic', id } })
  },

  // ── Materiality — finalize verdict ───────────────────────────
  // Locks in is_material / dma_status across every assessed topic. Returns
  // material vs not_material counts so the UI can show a confirmation toast.
  async finalizeMateriality(): Promise<{ material_count: number; not_material_count: number }> {
    return request<{ ok: boolean; material_count: number; not_material_count: number }>('/org', {
      method: 'POST',
      json: { action: 'finalize-materiality' },
    })
  },
}
