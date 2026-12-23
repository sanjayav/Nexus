/**
 * Display label for a disclosure item's split (`questionnaire_item.scope_split`):
 * "scope_2_location" → "Scope 2 · location-based" / “范围2 · 基于位置”.
 *
 * The stored value is a machine token and is never shown raw. Labels live in
 * `components.split.*`; Scope 3 categories ("scope_3_c7") share one pattern.
 * A token the catalogue does not know yet falls back to its words
 * ("some_new_split" → "some new split") so nothing renders with underscores.
 */

/** Minimal translate signature: the `t` from `useTranslation()`. */
type TFn = (key: string, options?: Record<string, unknown>) => string

const SCOPE3_CATEGORY = /^scope_3_c(\d{1,2})$/

export function splitLabel(t: TFn, token: string | null | undefined): string {
  if (!token) return ''
  const category = SCOPE3_CATEGORY.exec(token)
  if (category) return t('components.split.scope3Category', { n: category[1] })
  return t(`components.split.${token}`, { defaultValue: token.replace(/_/g, ' ') })
}
