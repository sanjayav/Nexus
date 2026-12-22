/**
 * Render-time Chinese spacing (house style, src/i18n/zhTerminology.ts).
 *
 * Copy is written with a space around placeholders that usually hold Latin
 * text or numbers (`{{framework}} 的…`, `GRI 305`). When the value turns out to
 * be Chinese — a framework or entity named in Chinese — that space lands
 * between two Han characters ("上交所指引 的"), which is never correct. This
 * removes a single space between two Han characters and leaves Han–Latin and
 * Han–digit spacing alone.
 */
const HAN_SPACE_HAN = /([\u3400-\u9fff\uf900-\ufaff]) (?=[\u3400-\u9fff\uf900-\ufaff])/g

export function tidyZhSpacing(text: string): string {
  return text.includes(' ') ? text.replace(HAN_SPACE_HAN, '$1') : text
}

/** i18next post-processor: applies `tidyZhSpacing` to zh output only. */
export const zhSpacingPostProcessor = {
  type: 'postProcessor' as const,
  name: 'zhSpacing',
  process(value: string, _key: string | string[], _options: unknown, translator: { language?: string }): string {
    return translator.language?.startsWith('zh') && typeof value === 'string' ? tidyZhSpacing(value) : value
  },
}
