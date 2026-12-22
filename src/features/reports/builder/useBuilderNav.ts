import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ReportDetail } from '../api'
import { isFrozen } from '../present'

export type Panel = 'data' | 'section' | 'signoff'
const PANELS: readonly Panel[] = ['data', 'section', 'signoff']

/**
 * The builder's place lives in the URL so it can be linked and survives a
 * reload: `?section=<id>` (open section, default the first) and
 * `?panel=data|section|signoff` (default: sign-off once the content is
 * frozen, else data; readers without draft access only get sign-off).
 */
export function useBuilderNav(d: ReportDetail | undefined) {
  const [params, setParams] = useSearchParams()
  const sectionId = params.get('section') ?? d?.sections[0]?.id ?? null
  const section = d?.sections.find((s) => s.id === sectionId) ?? null
  const asked = params.get('panel') as Panel | null
  const fallback: Panel = d && isFrozen(d.report.state) ? 'signoff' : 'data'
  const panel: Panel = d && !d.me.canSeeDrafts ? 'signoff' : asked && PANELS.includes(asked) ? asked : fallback

  const set = useCallback(
    (key: string, value: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set(key, value)
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  return {
    sectionId,
    section,
    panel,
    setSection: (id: string) => set('section', id),
    setPanel: (p: Panel) => set('panel', p),
  }
}
