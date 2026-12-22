/**
 * Lint ratchet: ESLint over the whole repository, judged against eslint-baseline.json.
 *
 *   npm run lint                              check (CI gate)
 *   npm run lint:baseline                     lower the baseline to today's counts (never raises one)
 *   npm run lint:baseline -- --allow-increase record today's counts even where they rose (new rule, deliberate exception)
 *   npm run lint -- --report                  per-rule table: baseline, current, delta
 *
 * The check fails when:
 *   - a file cannot be parsed (fatal), or
 *   - any rule reports more problems than its baseline (a rule with no baseline has a budget of 0).
 * Counts are per rule across the whole repository, not per file, so moving code between files (the restructure)
 * does not disturb the baseline; adding a violation anywhere does.
 *
 * eslint.config.js reads the same file: a rule with a baseline above 0 is a warning, every other rule is an error.
 * When a count reaches 0 and the baseline is re-recorded, the rule leaves the file and becomes an error.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Same key as UNUSED_DIRECTIVE in eslint.config.js: unused eslint-disable comments carry no ruleId. */
const UNUSED_DIRECTIVE = '(unused-disable-directive)'
const BASELINE_FILE = join(ROOT, 'eslint-baseline.json')
const MAX_LISTED = 40

interface Baseline {
  $comment?: string
  rules: Record<string, number>
}

interface Occurrence {
  file: string
  line: number
  column: number
  message: string
}

const args = new Set(process.argv.slice(2))
const UPDATE = args.has('--update')
const ALLOW_INCREASE = args.has('--allow-increase')
const REPORT = args.has('--report')
const IN_GITHUB = process.env.GITHUB_ACTIONS === 'true'

function readBaseline(): Baseline {
  if (!existsSync(BASELINE_FILE)) return { rules: {} }
  const parsed = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Partial<Baseline>
  return { $comment: parsed.$comment, rules: parsed.rules ?? {} }
}

function writeBaseline(counts: Map<string, number>, previous: Baseline): void {
  const rules = Object.fromEntries(
    [...counts.entries()].filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b)),
  )
  const body: Baseline = {
    $comment:
      previous.$comment ??
      'Legacy lint violations per rule. Maintained by `npm run lint:baseline`; counts may only go down. See scripts/lint-ratchet.ts.',
    rules,
  }
  writeFileSync(BASELINE_FILE, JSON.stringify(body, null, 2) + '\n')
}

/** Files changed on this branch or in the working tree, so increases can be pointed at the likely culprit. */
function changedFiles(): Set<string> {
  const run = (cmdArgs: string[]): string[] => {
    try {
      return execFileSync('git', cmdArgs, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
        .split('\n')
        .filter(Boolean)
    } catch {
      return []
    }
  }
  const files = [...run(['diff', '--name-only', 'HEAD']), ...run(['ls-files', '--others', '--exclude-standard'])]
  const base = process.env.GITHUB_BASE_REF
  if (base) files.push(...run(['diff', '--name-only', `origin/${base}...HEAD`]))
  return new Set(files)
}

async function main(): Promise<void> {
  const baseline = readBaseline()
  const eslint = new ESLint({ cwd: ROOT })
  const results = await eslint.lintFiles(['.'])

  const counts = new Map<string, number>()
  const occurrences = new Map<string, Occurrence[]>()
  const fatal: Occurrence[] = []
  for (const result of results) {
    const file = relative(ROOT, result.filePath)
    for (const m of result.messages) {
      const where: Occurrence = { file, line: m.line, column: m.column, message: m.message }
      if (m.fatal) {
        fatal.push(where)
        continue
      }
      const rule = m.ruleId ?? UNUSED_DIRECTIVE
      counts.set(rule, (counts.get(rule) ?? 0) + 1)
      const list = occurrences.get(rule) ?? []
      list.push(where)
      occurrences.set(rule, list)
    }
  }

  const ruleIds = [...new Set([...Object.keys(baseline.rules), ...counts.keys()])].sort()
  const rows = ruleIds.map((rule) => {
    const before = baseline.rules[rule] ?? 0
    const now = counts.get(rule) ?? 0
    return { rule, before, now, delta: now - before }
  })
  const increased = rows.filter((r) => r.delta > 0)
  const decreased = rows.filter((r) => r.delta < 0)
  const total = (pick: 'before' | 'now'): number => rows.reduce((sum, r) => sum + r[pick], 0)

  if (REPORT || UPDATE) {
    const width = Math.max(...rows.map((r) => r.rule.length), 10)
    console.log(`${'rule'.padEnd(width)}  baseline   current   delta`)
    for (const r of rows) {
      const delta = r.delta === 0 ? '' : r.delta > 0 ? `+${r.delta}` : String(r.delta)
      console.log(
        `${r.rule.padEnd(width)}  ${String(r.before).padStart(8)}  ${String(r.now).padStart(8)}  ${delta.padStart(6)}`,
      )
    }
    console.log(`${'total'.padEnd(width)}  ${String(total('before')).padStart(8)}  ${String(total('now')).padStart(8)}`)
    console.log('')
  }

  if (fatal.length) {
    console.error(`✗ ${fatal.length} file(s) could not be linted:`)
    for (const f of fatal) {
      console.error(`  ${f.file}:${f.line}:${f.column}  ${f.message}`)
      if (IN_GITHUB) console.log(`::error file=${f.file},line=${f.line},col=${f.column}::${f.message}`)
    }
    process.exitCode = 1
    return
  }

  if (UPDATE) {
    // Lower every count that went down. Without --allow-increase a count that went up keeps its old value (so the
    // check keeps failing until it is fixed); one agent's new violation never blocks another agent's ratchet.
    const next = new Map<string, number>()
    for (const r of rows) next.set(r.rule, ALLOW_INCREASE ? r.now : Math.min(r.before, r.now))
    writeBaseline(next, baseline)
    const recorded = [...next.values()].reduce((sum, n) => sum + n, 0)
    console.log(`✓ eslint-baseline.json: ${total('before')} → ${recorded} legacy problems.`)
    const promoted = rows.filter((r) => r.before > 0 && r.now === 0).map((r) => r.rule)
    if (promoted.length) console.log(`  Now errors (no legacy violations left): ${promoted.join(', ')}`)
    if (increased.length && !ALLOW_INCREASE) {
      console.error(
        '✗ Not raised (fix these, or pass --allow-increase if the increase is deliberate and say why in the PR):',
      )
      for (const r of increased) console.error(`  ${r.rule}: baseline ${r.before}, now ${r.now}`)
      process.exitCode = 1
    }
    return
  }

  if (increased.length) {
    const changed = changedFiles()
    console.error('✗ New lint violations (rule count above eslint-baseline.json):\n')
    for (const r of increased) {
      console.error(`  ${r.rule}: ${r.before} → ${r.now} (+${r.delta})`)
      const all = occurrences.get(r.rule) ?? []
      const inChanged = all.filter((o) => changed.has(o.file))
      const listed = (inChanged.length ? inChanged : all).slice(0, MAX_LISTED)
      if (inChanged.length) console.error('    in files changed on this branch:')
      for (const o of listed) {
        console.error(`    ${o.file}:${o.line}:${o.column}  ${o.message}`)
        if (IN_GITHUB && inChanged.length) {
          console.log(`::error file=${o.file},line=${o.line},col=${o.column},title=${r.rule}::${o.message}`)
        }
      }
      const rest = (inChanged.length ? inChanged : all).length - listed.length
      if (rest > 0) console.error(`    … and ${rest} more (npx eslint <file> for details)`)
      console.error('')
    }
    console.error('Fix them. If an increase is deliberate, record it with `npm run lint:baseline -- --allow-increase`.')
    process.exitCode = 1
    return
  }

  console.log(`✓ lint: ${total('now')} legacy problems, none above the baseline (${total('before')}).`)
  if (decreased.length) {
    const freed = decreased.reduce((sum, r) => sum - r.delta, 0)
    console.log(
      `  ${freed} fewer than recorded. Lock it in with \`npm run lint:baseline\` and commit eslint-baseline.json.`,
    )
  }
}

main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
