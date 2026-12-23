/**
 * Language-mix rules: an English screen shows no Chinese, a Chinese screen
 * shows no English prose. Used by the static gate
 * (src/test/unit/language-mix.test.ts) over every string the product ships,
 * and by the browser gate (e2e/language-mix.spec.ts) over what is rendered.
 *
 * What counts as "English prose" on a Chinese screen: a Latin token with two
 * or more consecutive lower-case letters ("emissions", "Webhook") that is not
 * on the reviewed list in `LATIN_ALLOWED`. Identifiers are not prose and pass
 * without a list: codes and acronyms in capitals (GRI, ESRS, HKEX-B5, PDF,
 * API), anything containing a digit (IFRS S2, R-410A, AR6), chemical formulae
 * and unit symbols built from single letters (tCO₂e, kWh, MWh, m³).
 */

/** Han characters and full-width / CJK punctuation. */
export const CJK = /[\u3400-\u9fff\uf900-\ufaff\u3001-\u303f\uff01-\uff5e]/

const TOKEN = /[A-Za-z][A-Za-z0-9₀-₉'’&-]*/g

/** Remove what is never prose: interpolation, markup, URLs, domains, e-mail addresses. */
export function stripNonProse(text: string): string {
  return text
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/\{[a-zA-Z_]+\}/g, ' ')
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, ' ')
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:org|com|cn|net|io)\b/g, ' ')
}

/** A Latin token that reads as a word (not a code, acronym, formula or unit symbol). */
export function isLatinWord(token: string): boolean {
  return /[a-z]{2}/.test(token) && !/[0-9₀-₉]/.test(token)
}

/**
 * Latin words that stay Latin in Simplified Chinese product copy, with the
 * reason for each group. Adding a word here is a reviewed decision: if a
 * Chinese term exists and mainland products use it, translate instead.
 */
export const LATIN_ALLOWED: ReadonlyArray<{ why: string; words: readonly string[] }> = [
  {
    why: 'Our own product and company names are not translated.',
    words: ['Nexus', 'Aeiforo', 'SmartESG'],
  },
  {
    why: 'Names of standards, bodies and registries that are cited in Latin in Chinese filings.',
    words: ['Protocol', 'Verra', 'ecoinvent', 'F-gas', 'Scope', 'Tier', 'Carbon', 'Jet'],
  },
  {
    why: 'Third-party products and vendors keep their trade names.',
    words: [
      ...['Excel', 'Word', 'Azure', 'Okta', 'OneLogin', 'Google', 'Workspace', 'Authenticator', 'Password', 'Authy'],
      ...['Apple', 'Anthropic', 'Claude', 'OpenAI', 'DeepSeek', 'NetSuite', 'Snowflake', 'HyperFormula', 'Lark'],
      ...['OpenTimestamps', 'CoreFiling', 'ParsePort', 'Postgres', 'Microsoft', 'Graph', 'Resend', 'Supabase'],
      ...['WorkOS', 'Liveblocks', 'Sentry'],
    ],
  },
  {
    why: 'Technical terms mainland developer and IT products keep in Latin, and protocol vocabulary quoted verbatim.',
    words: ['Webhook', 'OAuth', 'Bearer', 'Token', 'SaaS', 'https', 'xhtml', 'ots', 'If-Match', 'expected', 'version'],
  },
  {
    why: 'Labels quoted from an identity provider’s own English console, so an administrator can find the field.',
    words: ['Tenant', 'Secret', 'Application', 'Provisioning', 'Integration', 'connector', 'base'],
  },
  {
    why: 'Keyboard keys are printed as on the keyboard.',
    words: ['Enter', 'Shift', 'Esc', 'Cmd'],
  },
  {
    why: 'Unit symbols with a two-letter prefix, and unit words that are part of a factor’s published unit.',
    words: ['kg', 'km', 'kgCO'],
  },
  {
    why: 'A language is named in its own language in the language switcher.',
    words: ['English'],
  },
  {
    why: 'Identifiers shown or typed exactly: a role slug, a category key, a framework id, an IANA time zone.',
    words: ['plant-lead', 'stationary', 'combustion', 'cn-sse', 'Asia', 'Shanghai'],
  },
]

const ALLOWED = new Set(LATIN_ALLOWED.flatMap((g) => g.words))

/** Latin words in a string that a Chinese screen should not show. Empty when the string is clean. */
export function latinWordsIn(text: string, extraAllowed?: ReadonlySet<string>): string[] {
  const found = new Set<string>()
  for (const token of stripNonProse(text).match(TOKEN) ?? []) {
    // "kgCO₂e/kWh" tokenises as "kgCO"; possessives and hyphenated compounds are checked whole and by part.
    if (!isLatinWord(token) || ALLOWED.has(token) || extraAllowed?.has(token)) continue
    const parts = token.split(/[-'’]/).filter(Boolean)
    if (parts.length > 1 && parts.every((p) => !isLatinWord(p) || ALLOWED.has(p) || extraAllowed?.has(p))) continue
    found.add(token)
  }
  return [...found]
}

/** True when a string an English screen shows contains Chinese. */
export function hasCjk(text: string): boolean {
  return CJK.test(text)
}
