import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { CALCULATORS, findCalculator, hasCalculator, type CalcDescriptor } from '../../../calculators/registry'
import { localizeCalc } from '../../../calculators/labels'
import { itemLabel } from '../../../lib/itemLabel'

export interface CalculatorGroup {
  descriptor: CalcDescriptor
  items: NexusQuestionnaireItem[]
}

/**
 * The line-item calculators that apply to this questionnaire, one group per
 * registered calculator, plus the Calculator-mode items with no formula.
 */
export function useCalculatorCatalog(items: NexusQuestionnaireItem[] | undefined, query: string) {
  const { t, i18n } = useTranslation()

  const all = useMemo<CalculatorGroup[]>(() => {
    const by = new Map<string, NexusQuestionnaireItem[]>()
    for (const item of items ?? []) {
      const d = findCalculator(item)
      if (!d) continue
      by.set(d.id, [...(by.get(d.id) ?? []), item])
    }
    return CALCULATORS.flatMap((d) => {
      const its = by.get(d.id)
      return its ? [{ descriptor: d, items: its }] : []
    })
  }, [items])

  const groups = useMemo<CalculatorGroup[]>(() => {
    const q = query.toLowerCase().trim()
    const out: CalculatorGroup[] = []
    for (const g of all) {
      const ld = localizeCalc(t, g.descriptor)
      const its = g.items.filter((item) => {
        if (!q) return true
        const hay = `${g.descriptor.title} ${ld.title} ${ld.description} ${item.line_item} ${itemLabel(item, i18n.language)} ${item.gri_code} ${item.section}`
        return hay.toLowerCase().includes(q)
      })
      if (its.length) out.push({ descriptor: ld, items: its })
    }
    return out
  }, [all, query, t, i18n.language])

  const uncovered = useMemo(
    () =>
      (items ?? []).filter(
        (i) => i.entry_mode_default === 'Calculator' && !hasCalculator(i) && i.reporting_scope === 'group',
      ),
    [items],
  )

  const lineItems = all.reduce((n, g) => n + g.items.length, 0)
  return { all, groups, uncovered, lineItems }
}
