// ESLint flat config for the whole repository (SPA, Vercel routes, server modules, shared code, db, scripts, e2e).
//
// Severity is ratcheted, not hand-picked:
//   - every enabled rule is an ERROR, unless eslint-baseline.json records legacy violations for it;
//   - a rule with a recorded baseline is a WARNING, and `npm run lint` (scripts/lint-ratchet.ts) fails as soon as
//     its count rises above the baseline. When a rule's count reaches 0 and the baseline is updated, the rule drops
//     out of the file and becomes an error automatically.
// See README §11 "Lint and format" for the workflow.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import boundaries from 'eslint-plugin-boundaries'
import prettier from 'eslint-config-prettier'
import globals from 'globals'

const ROOT = fileURLToPath(new URL('.', import.meta.url))

/** Pseudo rule id the ratchet uses for "unused eslint-disable directive" reports (they carry no ruleId). */
export const UNUSED_DIRECTIVE = '(unused-disable-directive)'

const baselineFile = new URL('./eslint-baseline.json', import.meta.url)
/** @type {Record<string, number>} */
const baseline = existsSync(baselineFile) ? (JSON.parse(readFileSync(baselineFile, 'utf8')).rules ?? {}) : {}

/** @param {string} ruleId */
const ratchetedSeverity = (ruleId) => ((baseline[ruleId] ?? 0) > 0 ? 'warn' : 'error')

// ── File groups ────────────────────────────────────────────────────────────────────────────────────────────────
const SRC = ['src/**/*.{ts,tsx}']
const SERVER_SIDE = ['api/**/*.{ts,tsx}', 'server/**/*.{ts,tsx}', 'shared/**/*.ts', 'db/**/*.ts', 'scripts/**/*.ts']
const TOOLING_TS = ['e2e/**/*.ts', '*.config.ts']
const TESTS = ['src/test/**/*.{ts,tsx}', '**/*.test.{ts,tsx}', 'e2e/**/*.ts']
const CLIS = ['scripts/**/*.ts', 'db/**/*.ts', 'e2e/**/*.ts', '*.config.{ts,js}']
// Vercel route files: everything under api/ except `_*` helpers and `_*/` helper folders.
const API_ROUTES = ['api/**/*.{ts,tsx}']
const API_HELPERS = ['api/**/_*.{ts,tsx}', 'api/**/_*/**']

// ── Architecture (README §3) ───────────────────────────────────────────────────────────────────────────────────
// Every path is matched from the repository root (partialMatch: false); the first matching descriptor wins.
const ELEMENTS = [
  { type: 'entry', pattern: 'src/*.{ts,tsx}', partialMatch: false },
  { type: 'app', pattern: 'src/app', partialMatch: false },
  { type: 'feature', pattern: 'src/features/*', capture: ['feature'], partialMatch: false },
  { type: 'components', pattern: 'src/components', partialMatch: false },
  { type: 'ui', pattern: 'src/ui', partialMatch: false },
  { type: 'lib', pattern: 'src/lib', partialMatch: false },
  { type: 'domain', pattern: 'src/calculators', partialMatch: false },
  { type: 'domain', pattern: 'src/data', partialMatch: false },
  { type: 'i18n', pattern: 'src/i18n', partialMatch: false },
  { type: 'src-test', pattern: 'src/test', partialMatch: false },
  { type: 'shared', pattern: 'shared', partialMatch: false },
  { type: 'api', pattern: 'api', partialMatch: false },
  { type: 'server', pattern: 'server', partialMatch: false },
  { type: 'db', pattern: 'db', partialMatch: false },
  { type: 'scripts', pattern: 'scripts', partialMatch: false },
  { type: 'e2e', pattern: 'e2e', partialMatch: false },
]
// The SPA's data layer: ui/ primitives must never reach it.
const FILE_CATEGORIES = [
  { pattern: 'src/lib/api.ts', category: 'data-client' },
  { pattern: 'src/lib/orgStore.ts', category: 'data-client' },
  { pattern: 'src/lib/http/**', category: 'data-client' },
  { pattern: 'src/lib/session{,/**,.ts,.tsx}', category: 'data-client' },
]
const SPA_RUNTIME = ['entry', 'app', 'feature', 'components', 'ui', 'lib', 'domain', 'i18n']
const SPA_ALL = [...SPA_RUNTIME, 'src-test']
const SERVER_CODE = ['api', 'server', 'db', 'scripts']

const BOUNDARY_POLICIES = [
  {
    from: { element: { types: SPA_RUNTIME } },
    disallow: { to: { element: { types: SERVER_CODE } } },
    message:
      'The SPA ({{ from.element.types.[0] }}) must not import server code ({{ to.element.types.[0] }}). Move shared logic to shared/.',
  },
  {
    from: { element: { type: 'shared' } },
    disallow: { to: { element: { types: [...SPA_ALL, ...SERVER_CODE] } } },
    message: 'shared/ is isomorphic: it must not import from {{ to.element.types.[0] }}.',
  },
  {
    from: { element: { types: ['api', 'server', 'db', 'scripts'] } },
    disallow: { to: { element: { types: SPA_RUNTIME } } },
    message: 'Server code must not import the SPA ({{ to.element.types.[0] }}). Move shared logic to shared/.',
  },
  {
    from: { element: { types: ['feature', 'components', 'lib', 'ui', 'domain', 'i18n'] } },
    disallow: { to: { element: { type: 'app' } } },
    message:
      '{{ from.element.types.[0] }} must not import app/ (the shell and route table sit on top of every feature).',
  },
  {
    from: { element: { type: 'ui' } },
    disallow: { to: { element: { types: ['feature', 'components'] } } },
    message: 'ui/ primitives must not import {{ to.element.types.[0] }}.',
  },
  {
    from: { element: { type: 'ui' } },
    disallow: { to: { file: { categories: 'data-client' } } },
    message: 'ui/ primitives never fetch: do not import the data layer ({{ to.file.path }}).',
  },
  // Features talk to each other only through components/, lib/, ui/ and shared/. The later policy wins, so the
  // second one re-allows a feature's own files.
  {
    from: { element: { type: 'feature' } },
    disallow: { to: { element: { type: 'feature' } } },
    message:
      'features/{{ from.element.captured.feature }} must not import features/{{ to.element.captured.feature }}: promote the shared piece to components/, lib/, ui/ or shared/.',
  },
  {
    from: { element: { type: 'feature' } },
    allow: { to: { element: { type: 'feature', captured: { feature: '{{ from.element.captured.feature }}' } } } },
  },
]

const config = defineConfig(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'public/**',
      '.vercel/**',
      'api/_fonts/**',
      'node_modules/**',
    ],
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: ratchetedSeverity(UNUSED_DIRECTIVE),
    },
  },

  // ── Base rule sets ──
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,

  // ── Type information: the SPA through the project service (tsconfig.json), everything else through
  //    tsconfig.eslint.json (tsconfig.api.json + server/, e2e/ and the root *.config.ts files).
  {
    files: SRC,
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: ROOT },
    },
  },
  {
    files: [...SERVER_SIDE, ...TOOLING_TS],
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { projectService: false, project: ['./tsconfig.eslint.json'], tsconfigRootDir: ROOT },
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { ...globals.node } },
  },

  // ── Rules for all TypeScript ──
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true, requireDefaultForNonUnion: false },
      ],
      '@typescript-eslint/no-non-null-assertion': 'warn',
      // `onClick={() => setOpen(false)}` is idiomatic React; flag only void values used as real expressions.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true, allowBoolean: true }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },

  // ── React (SPA only) ──
  {
    files: ['src/**/*.tsx', 'src/**/*.ts'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },

  // ── Architecture boundaries ──
  {
    files: ['src/**/*.{ts,tsx}', ...SERVER_SIDE, 'e2e/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': ELEMENTS,
      'boundaries/files': FILE_CATEGORIES,
      'boundaries/include': [
        'src/**/*',
        'api/**/*',
        'server/**/*',
        'shared/**/*',
        'db/**/*',
        'scripts/**/*',
        'e2e/**/*',
      ],
      'import/resolver': { node: { extensions: ['.ts', '.tsx', '.js', '.json'] } },
    },
    rules: {
      'boundaries/dependencies': ['error', { default: 'allow', policies: BOUNDARY_POLICIES }],
    },
  },

  // ── Vercel route files stay thin: SQL lives in server/<domain>/repo.ts (or the domain service), never in api/ ──
  // Catches `sql\`…\``, `ctx.sql\`…\``, `ctx.db\`…\`` and `.query()` / `.unsafe()` / `.transaction()` on either client.
  {
    files: API_ROUTES,
    ignores: API_HELPERS,
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "TaggedTemplateExpression[tag.type='Identifier'][tag.name=/^(sql|db)$/]",
          message: 'Route files must not contain SQL. Put the query in a repository (server/<domain>/repo.ts).',
        },
        {
          selector: "TaggedTemplateExpression[tag.type='MemberExpression'][tag.property.name=/^(sql|db)$/]",
          message: 'Route files must not contain SQL. Put the query in a repository (server/<domain>/repo.ts).',
        },
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.name=/^(sql|db)$/][callee.property.name=/^(query|unsafe|transaction)$/]",
          message: 'Route files must not contain SQL. Put the query in a repository (server/<domain>/repo.ts).',
        },
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.type='MemberExpression'][callee.object.property.name=/^(sql|db)$/][callee.property.name=/^(query|unsafe|transaction)$/]",
          message: 'Route files must not contain SQL. Put the query in a repository (server/<domain>/repo.ts).',
        },
      ],
    },
  },

  // ── Command-line programs print to stdout ──
  {
    files: CLIS,
    rules: { 'no-console': 'off' },
  },

  // ── Tests: assertions over untyped JSON bodies and mocks are expected ──
  {
    files: TESTS,
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/unbound-method': 'off',
      // Async stubs that satisfy an async interface without awaiting are normal in mocks.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['src/test/**/*.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // Formatting belongs to Prettier: turn off every stylistic rule last.
  prettier,
)

// Apply the ratchet: any enabled rule becomes 'warn' while it has a recorded baseline and 'error' once it has none.
export default config.map((block) => {
  if (!block.rules) return block
  const rules = Object.fromEntries(
    Object.entries(block.rules).map(([ruleId, entry]) => {
      const severity = Array.isArray(entry) ? entry[0] : entry
      if (severity === 'off' || severity === 0 || severity === undefined) return [ruleId, entry]
      const next = ratchetedSeverity(ruleId)
      return [ruleId, Array.isArray(entry) ? [next, ...entry.slice(1)] : next]
    }),
  )
  return { ...block, rules }
})
