import { useMemo, useState } from 'react'
import type { MaterialTopic } from '../../../lib/api/materiality'
import type { ContentIndexRow } from '../api'

export type StatusFilter = 'all' | ContentIndexRow['status']

export interface IndexSummary {
  total: number
  fully: number
  partially: number
  omitted: number
  /** Share of disclosures fully reported, 0–100. */
  pct: number
}

/** The base code of a row ("E1-6 (a)" → "E1-6"), the key material topics link to. */
export const baseCode = (code: string) => code.split(' ')[0]

/** Deep link into the editor at one disclosure (resolved to its first cell). */
export const editorHref = (frameworkId: string, r: Pick<ContentIndexRow, 'gri_code' | 'line_item'>) =>
  `/disclosure-editor/${encodeURIComponent(frameworkId)}?code=${encodeURIComponent(r.gri_code)}&line=${encodeURIComponent(r.line_item)}`

/**
 * Content index view model: search, status and "material only" filters,
 * the topic lookup and the coverage summary. The summary follows search and
 * the material filter (not the status filter) so its figures can act as
 * status filters themselves.
 */
export function useContentIndexModel(
  rows: ContentIndexRow[],
  topics: MaterialTopic[],
  frameworkId: string,
  zh: boolean,
) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [materialOnly, setMaterialOnly] = useState(false)

  // CN frameworks put every item under one section; their subsection is the real topic.
  const singleSection = useMemo(
    () => new Set(rows.map((r) => r.section)).size <= 1 && rows.some((r) => r.subsection),
    [rows],
  )
  const sectionOf = useMemo(
    () => (r: ContentIndexRow) =>
      singleSection ? (zh && r.subsection_zh) || r.subsection : (zh && r.section_zh) || r.section,
    [singleSection, zh],
  )

  const { topicByCode, materialCodes } = useMemo(() => {
    const byCode = new Map<string, MaterialTopic>()
    const material = new Set<string>()
    for (const tp of topics) {
      if (tp.framework_id !== frameworkId) continue
      for (const c of tp.linked_gri_codes) {
        byCode.set(c, tp)
        if (tp.dma_status === 'material') material.add(c)
      }
    }
    return { topicByCode: byCode, materialCodes: material }
  }, [topics, frameworkId])

  const scoped = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (materialOnly && !materialCodes.has(baseCode(r.gri_code))) return false
      if (!q) return true
      return [r.gri_code, r.line_item, r.line_item_zh ?? '', sectionOf(r)].some((x) => x.toLowerCase().includes(q))
    })
  }, [rows, query, materialOnly, materialCodes, sectionOf])

  const visible = useMemo(
    () => (status === 'all' ? scoped : scoped.filter((r) => r.status === status)),
    [scoped, status],
  )

  const summary = useMemo<IndexSummary>(() => {
    const count = (s: ContentIndexRow['status']) => scoped.filter((r) => r.status === s).length
    const total = scoped.length
    const fully = count('fully')
    return {
      total,
      fully,
      partially: count('partially'),
      omitted: count('omitted'),
      pct: total ? Math.round((fully / total) * 100) : 0,
    }
  }, [scoped])

  const filtersOn = query.trim() !== '' || status !== 'all' || materialOnly
  const clear = () => {
    setQuery('')
    setStatus('all')
    setMaterialOnly(false)
  }

  return {
    query,
    setQuery,
    status,
    setStatus,
    materialOnly,
    setMaterialOnly,
    singleSection,
    sectionOf,
    topicByCode,
    visible,
    summary,
    filtersOn,
    clear,
  }
}

export type ContentIndexModel = ReturnType<typeof useContentIndexModel>
