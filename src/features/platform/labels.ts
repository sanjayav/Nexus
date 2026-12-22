import { parseRegion, residencyLabel } from '../../../shared/regions'

/** Where an org's data is stored, in the UI language (shared/regions). */
export function regionLabel(region: string | null | undefined, language: string | undefined): string {
  const r = parseRegion(region)
  return r ? residencyLabel(r, language ?? 'en') : (region ?? '—')
}
