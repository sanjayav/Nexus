/**
 * Bundle budget: fails when the JavaScript a visitor must download before the first route renders outgrows its
 * budget.
 *
 *   npm run build && npm run bundle:budget          checks dist/
 *   npx tsx scripts/bundle-budget.ts --dir <path>   checks another build output
 *
 * "Initial JS" is the entry chunk (the `<script type="module" src="/assets/…">` in dist/index.html) plus every chunk
 * it preloads (`<link rel="modulepreload">`): the browser fetches and parses all of them before anything renders.
 * The budget is on that total, not on the entry chunk alone, because the bundler is free to move shared code
 * between the entry and the chunks it preloads (Vite 8 / Rolldown split the old single entry into several
 * preloaded chunks) without the visitor downloading a byte less.
 *
 * Budgets ratchet down. Today's are the 2026-12-22 sizes after the Vite 8 upgrade + 5%
 * (initial JS 1,112,358 B raw / 331,126 B gzip). Lower the numbers below whenever a change makes the initial
 * download smaller, so the gain cannot silently erode.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const INITIAL_MAX_BYTES = 1_167_976
const INITIAL_MAX_GZIP_BYTES = 347_682

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

interface Asset {
  path: string
  bytes: number
  gzip: number
}

interface BundleReport {
  entry: Asset
  preloaded: Asset[]
}

function measure(distDir: string, href: string): Asset {
  const file = join(distDir, href.replace(/^\//, ''))
  if (!existsSync(file)) throw new Error(`${href} is referenced by index.html but missing from ${distDir}`)
  const body = readFileSync(file)
  return { path: href, bytes: statSync(file).size, gzip: gzipSync(body, { level: 9 }).length }
}

/** Reads the entry chunk and its modulepreloads from a Vite build's index.html. */
function readBundle(distDir: string): BundleReport {
  const indexFile = join(distDir, 'index.html')
  if (!existsSync(indexFile)) throw new Error(`${indexFile} not found. Run \`npm run build\` first.`)
  const html = readFileSync(indexFile, 'utf8')
  const entries = [...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+\.js)"/g)].map((m) => m[1])
  if (entries.length !== 1 || !entries[0]) {
    throw new Error(`Expected exactly one module entry script in ${indexFile}, found ${entries.length}.`)
  }
  const preloads = [...html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+\.js)"/g)].map((m) => m[1])
  return {
    entry: measure(distDir, entries[0]),
    preloaded: preloads.filter((p): p is string => !!p).map((p) => measure(distDir, p)),
  }
}

const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`

function main(): void {
  const dirFlag = process.argv.indexOf('--dir')
  const distDir = resolve(ROOT, dirFlag > -1 ? (process.argv[dirFlag + 1] ?? 'dist') : 'dist')
  const { entry, preloaded } = readBundle(distDir)

  const initialBytes = entry.bytes + preloaded.reduce((sum, a) => sum + a.bytes, 0)
  const initialGzip = entry.gzip + preloaded.reduce((sum, a) => sum + a.gzip, 0)
  console.log(`entry      ${entry.path}  ${kb(entry.bytes)} raw / ${kb(entry.gzip)} gzip`)
  for (const a of preloaded) console.log(`preloaded  ${a.path}  ${kb(a.bytes)} raw / ${kb(a.gzip)} gzip`)
  console.log(`initial JS ${kb(initialBytes)} raw / ${kb(initialGzip)} gzip`)
  console.log(`budget     initial JS ≤ ${kb(INITIAL_MAX_BYTES)} raw / ${kb(INITIAL_MAX_GZIP_BYTES)} gzip`)

  const over: string[] = []
  if (initialBytes > INITIAL_MAX_BYTES) over.push(`raw ${initialBytes} B > ${INITIAL_MAX_BYTES} B`)
  if (initialGzip > INITIAL_MAX_GZIP_BYTES) over.push(`gzip ${initialGzip} B > ${INITIAL_MAX_GZIP_BYTES} B`)
  if (over.length) {
    console.error(`✗ Initial JS over budget: ${over.join(', ')}.`)
    console.error('  Load the new code lazily (React.lazy / dynamic import) instead of raising the budget.')
    process.exitCode = 1
    return
  }
  const headroom = Math.min(INITIAL_MAX_BYTES - initialBytes, INITIAL_MAX_GZIP_BYTES - initialGzip)
  console.log(`✓ Initial JS within budget (${kb(headroom)} headroom on the tighter limit).`)
}

main()
