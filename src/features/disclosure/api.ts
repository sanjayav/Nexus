/** Disclosure feature endpoints: the content index (api/org) and XBRL footnotes (api/footnotes). */
import { request } from '../../lib/http/client'
import type { ResponseType } from '../../lib/api/assignments'

export interface ContentIndexRow {
  /** `${gri_code}|${line_item}` — one row per disclosure line. */
  id: string
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  section: string
  subsection: string
  /** Simplified Chinese headings (null until the column is seeded). */
  section_zh?: string | null
  subsection_zh?: string | null
  unit: string | null
  reporting_scope: string
  total: number
  approved: number
  in_review: number
  status: 'fully' | 'partially' | 'omitted'
  response_type: ResponseType | null
}

export const disclosureApi = {
  contentIndex: (frameworkId: string, signal?: AbortSignal) =>
    request<ContentIndexRow[]>('/org', { query: { view: 'content-index', framework_id: frameworkId }, signal }),
}

export interface XbrlFootnote {
  id: string
  data_value_id: string
  footnote_text: string
  created_by: string | null
  created_at: string
  author_name?: string | null
}

export const footnotes = {
  list: (dataValueId: string, signal?: AbortSignal) =>
    request<{ footnotes: XbrlFootnote[] }>('/footnotes', { query: { data_value_id: dataValueId }, signal }),
  create: (dataValueId: string, footnoteText: string) =>
    request<{ footnote: XbrlFootnote }>('/footnotes', {
      method: 'POST',
      json: { data_value_id: dataValueId, footnote_text: footnoteText },
    }),
  remove: (id: string) => request<{ ok: true; id: string }>('/footnotes', { method: 'DELETE', query: { id } }),
}
