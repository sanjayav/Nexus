import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CATEGORY_KEYS, type GwpCategory, type GwpRecord, type GwpSet } from './data'

/** Localised names for gases, categories, lifetimes and value sets. */
export function useGwpLabels() {
  const { t } = useTranslation()
  return useMemo(
    () => ({
      category: (c: GwpCategory) => t(`gwp.categories.${CATEGORY_KEYS[c]}`),
      gas: (g: GwpRecord) => t(`gwp.gases.${g.id}`, { defaultValue: g.name }),
      notes: (g: GwpRecord) => (g.notes ? t(`gwp.notes.${g.id}`, { defaultValue: g.notes }) : null),
      cas: (g: GwpRecord) => (g.casNumber === 'Blend' ? t('gwp.blend') : g.casNumber),
      set: (s: GwpSet) => t(`gwp.sets.${s}.label`),
      lifetime: (s: string) => {
        if (s === 'Variable') return t('gwp.lifetime.variable')
        if (s === 'N/A') return t('gwp.na')
        if (s === 'Days') return t('gwp.lifetime.days')
        const m = /^([\d.,]+) (years|days)$/.exec(s)
        if (m) return t(m[2] === 'years' ? 'gwp.lifetime.years' : 'gwp.lifetime.nDays', { n: m[1] })
        return s
      },
    }),
    [t],
  )
}

export type GwpLabels = ReturnType<typeof useGwpLabels>
