import i18next, { type TFunction } from 'i18next'
import { capitalLabelKey, subsectionLabelKey } from '../../lib/spdTemplate'

/**
 * Section / subsection display names, from the one canonical dictionary:
 * `perfReport.capitals.*` / `perfReport.subsections.*` (via capitalLabelKey /
 * subsectionLabelKey in reports/spdTemplate). That dictionary also carries the
 * questionnaire names ("Emissions", "Governance", "Anti-corruption"…), so
 * Chinese screens never leak English; unknown names fall back to the raw name.
 * A framework authored in Chinese carries its own names (section_zh /
 * subsection_zh) — in zh those win over the dictionary.
 */
export interface SectionedItem {
  section?: string | null
  subsection?: string | null
  section_zh?: string | null
  subsection_zh?: string | null
}

const isZh = () => (i18next.language || '').startsWith('zh')

export function sectionLabel(t: TFunction, name?: string | null, zh?: string | null): string {
  if (zh && isZh()) return zh
  if (!name) return ''
  return t(capitalLabelKey(name), { defaultValue: name })
}

export function subsectionLabel(t: TFunction, name?: string | null, zh?: string | null): string {
  if (zh && isZh()) return zh
  if (!name) return ''
  return t(subsectionLabelKey(name), { defaultValue: name })
}

/** A questionnaire item's section: its own Chinese name in zh (section_zh), else the dictionary. */
export function itemSectionLabel(t: TFunction, item: SectionedItem): string {
  return sectionLabel(t, item.section, item.section_zh)
}

/** A questionnaire item's subsection: subsection_zh in zh, else the dictionary. */
export function itemSubsectionLabel(t: TFunction, item: SectionedItem): string {
  return subsectionLabel(t, item.subsection, item.subsection_zh)
}

/** "2s ago" / "5 min ago" — used by the save indicator and cell metadata. */
export function relativeTime(t: TFunction, at: number | string, now = Date.now()): string {
  const then = typeof at === 'number' ? at : new Date(at).getTime()
  if (!Number.isFinite(then)) return ''
  const s = Math.max(0, Math.round((now - then) / 1000))
  if (s < 5) return t('entry.rel.justNow')
  if (s < 60) return t('entry.rel.seconds', { count: s })
  const m = Math.round(s / 60)
  if (m < 60) return t('entry.rel.minutes', { count: m })
  const h = Math.round(m / 60)
  if (h < 24) return t('entry.rel.hours', { count: h })
  return t('entry.rel.days', { count: Math.round(h / 24) })
}
