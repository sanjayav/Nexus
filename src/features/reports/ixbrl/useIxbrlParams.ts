import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { IxbrlParams } from './queries'

/**
 * Document parameters from the URL: ?year (default this year),
 * ?frameworks (comma list, default csrd-e1), ?include-unapproved=1.
 */
export function useIxbrlParams() {
  const [search, setSearch] = useSearchParams()
  const yearRaw = search.get('year')
  const fwRaw = search.get('frameworks')
  const unapproved = search.get('include-unapproved') === '1'

  const params = useMemo<IxbrlParams>(
    () => ({
      year: Number(yearRaw ?? new Date().getUTCFullYear()),
      frameworks: (fwRaw ?? 'csrd-e1')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      includeUnapproved: unapproved,
    }),
    [yearRaw, fwRaw, unapproved],
  )

  const setParam = (key: 'year' | 'frameworks' | 'include-unapproved', value: string | null) => {
    const next = new URLSearchParams(search)
    if (value == null || value === '') next.delete(key)
    else next.set(key, value)
    setSearch(next, { replace: true })
  }

  /** The frameworks field as typed (a trailing comma must survive while typing). */
  const frameworksText = fwRaw ?? 'csrd-e1'

  return { params, frameworksText, setParam }
}
