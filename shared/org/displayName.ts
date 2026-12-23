/**
 * An organisation's name in the reader's language.
 *
 * `organisations.name` / `legal_name` are the canonical names; `name_zh` /
 * `legal_name_zh` are the registered Chinese names, when the organisation has
 * them. A Chinese reader sees the Chinese name; every other reader, and any
 * organisation without one, sees the canonical name. The UI, e-mails and the
 * public report pages all pick through here so they never disagree.
 */
export interface OrgNames {
  name: string
  name_zh?: string | null
  legal_name?: string | null
  legal_name_zh?: string | null
}

const isZh = (locale: string | null | undefined) => (locale ?? '').toLowerCase().startsWith('zh')

/** Display name: `name_zh` for a zh reader when set, else `name`. */
export function orgDisplayName(o: Pick<OrgNames, 'name' | 'name_zh'>, locale: string | null | undefined): string {
  return (isZh(locale) && o.name_zh?.trim()) || o.name
}

/** Legal name: `legal_name_zh` for a zh reader when set, else `legal_name`; null when neither exists. */
export function orgLegalName(
  o: Pick<OrgNames, 'legal_name' | 'legal_name_zh'>,
  locale: string | null | undefined,
): string | null {
  return (isZh(locale) && o.legal_name_zh?.trim()) || o.legal_name || null
}
