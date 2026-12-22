/**
 * iXBRL preview — query keys and hooks over the reports feature's `ixbrl`
 * endpoints (../api). Generation is heavy, so a document is generated once
 * per parameter set and kept on screen while the next one is generated.
 */
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import i18n from '../../../i18n'
import { heavyQuery } from '../../../lib/queries/client'
import { ixbrl, type IxbrlPreviewResult } from '../api'

export interface IxbrlParams {
  year: number
  frameworks: string[]
  includeUnapproved: boolean
}

export const ixbrlKeys = {
  all: ['ixbrl'] as const,
  preview: (p: IxbrlParams) => ['ixbrl', 'preview', p.year, p.frameworks.join(','), p.includeUnapproved] as const,
}

export const sameParams = (a: IxbrlParams, b: IxbrlParams) =>
  a.year === b.year && a.includeUnapproved === b.includeUnapproved && a.frameworks.join(',') === b.frameworks.join(',')

export function useIxbrlPreview(params: IxbrlParams) {
  return useQuery({
    queryKey: ixbrlKeys.preview(params),
    queryFn: async (): Promise<IxbrlPreviewResult> => {
      const r = await ixbrl.preview(params)
      // A malformed response surfaces as an error, never a crash.
      if (typeof r !== 'object' || !Array.isArray((r as { coverage?: unknown }).coverage)) {
        throw new Error(i18n.t('ixbrl.errors.generate'))
      }
      return r
    },
    placeholderData: keepPreviousData,
    ...heavyQuery,
    staleTime: Infinity,
  })
}

/** Structural validation of a generated document; `variables` is the XHTML validated. */
export function useValidateIxbrl() {
  return useMutation({ mutationFn: (xhtml: string) => ixbrl.validate(xhtml) })
}
