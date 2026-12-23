/**
 * A reporting period's name in the UI language.
 *
 * A period is named when it is created; the suggested name is "FY 2026" in an
 * English session and “2026 年度” in a Chinese one, and most organisations keep
 * it. A name still in one of those two default shapes is shown in the reader's
 * language, so colleagues working in different languages do not see the other
 * language's default. Any name someone actually wrote is shown as written.
 */
const EN_DEFAULT = /^FY\s?(\d{4})$/i
const ZH_DEFAULT = /^(\d{4})\s?年度$/

export function periodDisplayLabel(label: string, language: string | undefined): string
export function periodDisplayLabel(label: string | null | undefined, language: string | undefined): string | undefined
export function periodDisplayLabel(label: string | null | undefined, language: string | undefined): string | undefined {
  if (!label) return label ?? undefined
  const text = label.trim()
  if (language?.startsWith('zh')) {
    const m = EN_DEFAULT.exec(text)
    return m ? `${m[1]} 年度` : label
  }
  const m = ZH_DEFAULT.exec(text)
  return m ? `FY ${m[1]}` : label
}
