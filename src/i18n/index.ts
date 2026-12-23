import i18n, { type BackendModule } from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { zhSpacingPostProcessor } from './zhSpacing'

/**
 * UI languages: en (source of truth — every key MUST exist in en) and zh
 * (Simplified Chinese). Each language is ONE lazily loaded chunk
 * (src/i18n/bundles/<lng>.ts = `<lng>.json` + every `locales/<lng>/<area>.json`
 * under the key `<area>`), so a session downloads only the language it shows.
 * Switching language (`i18n.changeLanguage`) fetches the other chunk first,
 * then re-renders.
 *
 * zh has no runtime fallback to en: src/test/unit/i18n-parity.test.ts gates
 * that zh translates every en key, so a zh session never needs the en chunk.
 *
 * Adding a locale: add `<code>.json`, `locales/<code>/*.json` mirroring en's
 * keys and `bundles/<code>.ts`, register it in LOADERS and in the TopBar /
 * settings language lists.
 */
type Dict = Record<string, unknown>
const LOADERS: Partial<Record<string, () => Promise<{ default: Dict }>>> = {
  en: () => import('./bundles/en'),
  zh: () => import('./bundles/zh'),
}

const bundleBackend: BackendModule = {
  type: 'backend',
  init: () => {},
  read(language, _namespace, callback) {
    const load = LOADERS[language]
    if (!load) {
      callback(null, {})
      return
    }
    load().then(
      (m) => callback(null, m.default),
      (err: unknown) => callback(err instanceof Error ? err : new Error(String(err)), false),
    )
  },
}

const ready = i18n
  .use(bundleBackend)
  .use(zhSpacingPostProcessor)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: { zh: [], default: ['en'] },
    supportedLngs: ['en', 'zh'],
    // 'zh-CN' / 'zh-Hans' browsers resolve to 'zh'; only base-language bundles exist.
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    interpolation: { escapeValue: false },
    // zh: no stray space between two Han characters after interpolation (zhSpacing.ts).
    postProcess: ['zhSpacing'],
    // Resources are loaded before the first render (initI18n) and before a
    // language switch completes, so components never need to suspend.
    react: { useSuspense: false },
    detection: {
      // Persist the user's choice so it survives reloads.
      order: ['localStorage', 'navigator', 'htmlTag'],
      lookupLocalStorage: 'aeiforo_lng',
      caches: ['localStorage'],
    },
  })

// Keep <html lang> in sync so the CJK font stack and line-height rules apply,
// and the tab title in the language on screen (index.html ships the English one).
const htmlLang = (lng: string) => (lng.startsWith('zh') ? 'zh-CN' : 'en')
function syncDocument(lng: string) {
  document.documentElement.lang = htmlLang(lng)
  if (i18n.exists('ui.brand.documentTitle')) document.title = i18n.t('ui.brand.documentTitle')
}
i18n.on('languageChanged', syncDocument)

/** Resolves once the active language's dictionary is loaded. Await before the first render. */
export function initI18n(): Promise<unknown> {
  return ready.then(() => {
    syncDocument(i18n.language ?? 'en')
  })
}

export default i18n
