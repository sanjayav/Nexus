import { chem } from './fmt'

/**
 * Localised text for a questionnaire item.
 *
 * `questionnaire_item.line_item` is the canonical (English) text and stays the
 * conflict key. Frameworks authored in Chinese (CN-SSE, CN-CSDS, HKEX ESG,
 * CASS-ESG) also carry `line_item_zh`; any framework may add it later.
 * When the UI language is Chinese and a translation exists, show it;
 * otherwise fall back to the canonical text.
 *
 * This is display text: greenhouse-gas formulae are subscripted on the way
 * out ("Biogenic CO2 emissions" → "Biogenic CO₂ emissions", fmt.chem), so the
 * stored and seeded titles stay plain ASCII.
 */
export interface LocalisableItem {
  line_item?: string | null
  lineItem?: string | null
  line_item_zh?: string | null
  lineItemZh?: string | null
}

export function itemLabel(item: LocalisableItem, language: string | undefined): string {
  const canonical = item.line_item ?? item.lineItem ?? ''
  if (language?.startsWith('zh')) {
    const zh = item.line_item_zh ?? item.lineItemZh
    if (zh) return chem(zh)
  }
  return chem(canonical)
}
