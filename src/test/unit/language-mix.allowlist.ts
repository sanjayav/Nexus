/**
 * Reviewed exceptions to the language-mix gate (src/i18n/languageMix.ts), by
 * the path the test reports (`<source>:<key>`). Words that are fine anywhere
 * in Chinese copy live in LATIN_ALLOWED instead; this file is for single
 * strings that legitimately carry the other language.
 */
export interface MixAllow {
  path: RegExp | string
  why: string
}

const OWN_NAME = 'The language switcher names each language in that language.'
const SAMPLE_REPORT =
  'Future Reporting shows a sample report in the report’s own language (English or Chinese), whatever the screen language.'

/** English strings that may contain Chinese. */
export const EN_MAY_CONTAIN_CJK: MixAllow[] = [
  { path: 'en.json:language.zh', why: OWN_NAME },
  { path: 'en/reviewUi.json:lang.zh', why: OWN_NAME },
  { path: 'en/future.json:write.docLanguages.zh', why: OWN_NAME },
  { path: /^en\/future\.json:document\.zh\./, why: SAMPLE_REPORT },
  {
    path: 'en/market.json:fields.icp.invalid',
    why: 'Shows the statutory ICP filing number format (京ICP备…号), which is Chinese by law and typed exactly so.',
  },
]

/** Chinese strings that may contain English prose. */
export const ZH_MAY_CONTAIN_LATIN: MixAllow[] = [{ path: /^zh\/future\.json:document\.en\./, why: SAMPLE_REPORT }]
