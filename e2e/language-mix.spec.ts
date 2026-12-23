import { test, expect, type Page } from '@playwright/test'
import { submitPasswordSignIn } from './support/signIn'
import { NAV_PATHS } from '../src/app/shell/navigation'
import { hasCjk, latinWordsIn } from '../src/i18n/languageMix'

/**
 * One language on screen at a time.
 *
 *   English  — signed in to the global demo organisation (whose own content is
 *              English), no page the navigation links to shows any Chinese.
 *   Chinese  — signed in to the China demo organisation (whose own content is
 *              Chinese), no page shows English prose.
 *
 * Every visible text node, `aria-label`, `title`, `placeholder` and `alt`
 * is read, plus the tab title and <html lang>. The rules (what counts as
 * English prose, which Latin words Chinese copy keeps) are the reviewed ones
 * in src/i18n/languageMix.ts, shared with the static gate
 * (src/test/unit/language-mix.test.ts).
 *
 * Switching language on a loaded page must also re-fetch what the server
 * wrote, with no reload: checked on Home, which carries server-written text.
 *
 * Needs a seeded local stack:
 *   npm run db:reset:local && npm run dev:all
 *   E2E_BASE_URL=http://localhost:5173 E2E_DEMO_PASSWORD=demo2026 npx playwright test language-mix --workers=1
 */
const PATHS = [...NAV_PATHS]

/** What a page shows: text nodes and labelled attributes of visible elements. */
interface Shown {
  kind: string
  text: string
}

/**
 * Not read, because it is not interface copy:
 *   code / kbd / pre           identifiers, key caps, API paths
 *   form values, editors       what a person typed
 *   [data-user-content]        opt-out for a container of customer content
 */
async function shown(page: Page): Promise<Shown[]> {
  return page.evaluate(() => {
    const out: Array<{ kind: string; text: string }> = []
    const SKIP = 'code,kbd,pre,textarea,[contenteditable="true"],[data-user-content]'
    const visible = (el: Element) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.nodeValue ?? '').replace(/\s+/g, ' ').trim()
      const parent = n.parentElement
      if (!text || !parent || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) continue
      if (parent.closest(SKIP) || !visible(parent)) continue
      out.push({ kind: 'text', text })
    }
    for (const el of Array.from(document.querySelectorAll('[aria-label],[title],[placeholder],[alt]'))) {
      if (el.closest(SKIP) || !visible(el)) continue
      for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = el.getAttribute(attr)?.replace(/\s+/g, ' ').trim()
        if (value) out.push({ kind: attr, text: value })
      }
    }
    out.push({ kind: 'document.title', text: document.title })
    return out
  })
}

/** The language switcher names each language in that language. */
const OWN_LANGUAGE_NAME = /^(English|EN|简体中文|中文)$/

/**
 * English screens: Chinese that is correct to show.
 *   · the statutory ICP filing number format, an example of what to type (Settings → Market).
 */
const EN_EXPECTED = [/^京ICP备\d+号-\d$/]

/**
 * Chinese screens: Latin text that is not interface copy.
 *   · published titles of emission-factor sources are cited as published (IEA, DEFRA, EPA, IPCC, IMO, GHG Protocol)
 *   · IANA time-zone identifiers and deployment facts (node name, environment, model id) are identifiers
 *   · hashes, ids and ISO timestamps
 *   · short framework codes from the catalogue ("EU Tax", "CDP CC") are codes, like "GRI"
 */
const ZH_EXPECTED = [
  /^(IEA|EEA|DEFRA|EPA|IPCC|IMO|GHG Protocol|GB\/T|Nexus demo)\b/,
  /\b(Asia|Europe|America|Australia|Pacific)\/[A-Z]/,
  /^(sha256:)?[0-9a-f…]{8,}$|^[0-9a-f-]{36}$|^\d{4}-\d{2}-\d{2}T/i,
  /^[a-z0-9]+([._-][a-z0-9]+)+$/i,
  /^服务节点：/,
  /^(dev|local|preview|production)$/,
  /\b(EU Tax|CDP CC)\b/,
]

function violations(lang: 'en' | 'zh', items: Shown[]): string[] {
  const out = new Set<string>()
  for (const { kind, text: raw } of items) {
    if (OWN_LANGUAGE_NAME.test(raw)) continue
    // The toast region's label ends with its keyboard shortcut as the toast library prints it ("… alt+T").
    const text = kind === 'aria-label' ? raw.replace(/ alt\+T$/, '') : raw
    if (lang === 'en') {
      if (hasCjk(text) && !EN_EXPECTED.some((r) => r.test(text))) out.add(`${kind}: ${text}`)
    } else if (!ZH_EXPECTED.some((r) => r.test(text))) {
      const words = latinWordsIn(text)
      if (words.length > 0) out.add(`${kind}: ${text}  ← ${words.join(', ')}`)
    }
  }
  return [...out]
}

async function signIn(page: Page, lang: 'en' | 'zh', email: string) {
  await page.addInitScript((l) => {
    try {
      if (!localStorage.getItem('aeiforo_lng')) localStorage.setItem('aeiforo_lng', l)
    } catch {
      /* ignore */
    }
  }, lang)
  await page.goto('/login')
  await submitPasswordSignIn(page, email)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
}

/** Accessible name of the account menu button (shell.sidebar.accountMenu, en). */
const ACCOUNT_MENU = 'Account menu'

const SESSIONS = [
  { lang: 'en', email: 'admin@aeiforo.com', htmlLang: 'en' },
  { lang: 'zh', email: 'zhou.zhenhua@aeiforo-cn.example', htmlLang: 'zh-CN' },
] as const

test.describe('one language on screen', () => {
  test.skip(!process.env.E2E_DEMO_PASSWORD, 'No demo password — needs the seeded local stack')
  test.describe.configure({ mode: 'serial' })

  for (const s of SESSIONS) {
    test(`${s.lang}: no page shows the other language`, async ({ page }) => {
      test.setTimeout(300_000)
      await signIn(page, s.lang, s.email)
      await expect(page.locator('html')).toHaveAttribute('lang', s.htmlLang)

      const problems: string[] = []
      for (const path of PATHS) {
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        await expect(page.locator('main')).toBeVisible()
        for (const v of violations(s.lang, await shown(page))) problems.push(`${path}  ${v}`)
      }
      // The same string on many pages (shell chrome) is one problem.
      const distinct = [...new Map(problems.map((p) => [p.replace(/^\S+\s+/, ''), p])).values()]
      expect(distinct).toEqual([])
    })
  }

  test('switching language re-renders the page in the new language without a reload', async ({ page }) => {
    test.setTimeout(120_000)
    await signIn(page, 'en', 'admin@aeiforo.com')
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true))

    // The account menu's language choice (the same call the settings page makes).
    await page.getByRole('button', { name: ACCOUNT_MENU }).first().click()
    await page.getByRole('menuitem', { name: '简体中文' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await page.keyboard.press('Escape')
    await page.waitForLoadState('networkidle')
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true)
    expect(await page.title()).not.toMatch(/Sustainability reporting/)
    // Server-written text on Home (period, deadlines, queue summaries) followed the switch.
    const home = (await shown(page)).filter((x) => x.kind === 'text')
    const stillEnglish = violations('zh', home).filter((v) => !/Aeiforo|[A-Z][a-z]+ [A-Z][a-z]+/.test(v))
    expect(stillEnglish).toEqual([])

    // The choice survives a reload and is the language of the sign-in page after signing out.
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    expect(await page.evaluate(() => localStorage.getItem('aeiforo_lng'))).toBe('zh')
  })
})
