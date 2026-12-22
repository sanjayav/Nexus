/**
 * Turning AI text into what is drawn: plain runs, numbered source markers and
 * numerals the server could not match to a source.
 *
 * Assistant-style text refers to sources as `[c1]`, `[c2]`, … (the citation
 * `key`). Sources are numbered 1, 2, 3 in the order the text first refers to
 * them, whatever their keys are. `unverified` ranges are offsets into the raw
 * text (UTF-16 code units), as the server reports them.
 */
import type { AiCitation, AiUnverifiedNumeral } from '../../lib/api/ai'

export type TextRun =
  { t: 'text'; text: string } | { t: 'cite'; n: number; citation: AiCitation } | { t: 'flag'; text: string }

export interface TextBlock {
  kind: 'p' | 'li' | 'h'
  runs: TextRun[]
}

/** "1 284.6 tCO₂e · 2026" for a numeric source; '' when the source carries no figure. */
export function citationFigure(c: AiCitation): string {
  const parts: string[] = []
  if (c.value) parts.push(c.unit ? `${c.value} ${c.unit}` : c.value)
  if (c.year != null) parts.push(String(c.year))
  return parts.join(' · ')
}

const MARKER = /\[(c\d+)\]/g

/** A marker cut off by the stream ("[c1" with no bracket yet) is held back until it completes. */
export function trimPartialMarker(text: string): string {
  return text.replace(/\[c?\d*$/, '')
}

/** The sources the text refers to, in order of first reference, each once. */
export function citedInOrder(text: string, citations: readonly AiCitation[]): AiCitation[] {
  const byKey = new Map(citations.map((c) => [c.key, c]))
  const seen = new Set<string>()
  const out: AiCitation[] = []
  for (const m of text.matchAll(MARKER)) {
    const c = byKey.get(m[1])
    if (c && !seen.has(c.key)) {
      seen.add(c.key)
      out.push(c)
    }
  }
  return out
}

/** Raw text → runs. Markers without a known source are dropped; flagged ranges that overlap a marker are ignored. */
export function toRuns(
  text: string,
  citations: readonly AiCitation[],
  unverified: readonly AiUnverifiedNumeral[] = [],
): TextRun[] {
  const order = new Map(citedInOrder(text, citations).map((c, i) => [c.key, { n: i + 1, citation: c }]))
  type Mark = { start: number; end: number; run: TextRun | null }
  const marks: Mark[] = []
  for (const m of text.matchAll(MARKER)) {
    const hit = order.get(m[1])
    marks.push({ start: m.index, end: m.index + m[0].length, run: hit ? { t: 'cite', ...hit } : null })
  }
  for (const u of unverified) {
    if (u.start < 0 || u.end > text.length || u.end <= u.start) continue
    if (marks.some((m) => u.start < m.end && m.start < u.end)) continue
    marks.push({ start: u.start, end: u.end, run: { t: 'flag', text: text.slice(u.start, u.end) } })
  }
  marks.sort((a, b) => a.start - b.start)
  const runs: TextRun[] = []
  let at = 0
  for (const m of marks) {
    if (m.start > at) {
      const before = text.slice(at, m.start)
      // A source marker sits directly after what it supports: no space before the chip.
      runs.push({ t: 'text', text: m.run?.t !== 'flag' ? before.replace(/[ \t]+$/, '') : before })
    }
    if (m.run) runs.push(m.run)
    at = m.end
  }
  if (at < text.length) runs.push({ t: 'text', text: text.slice(at) })
  return runs
}

const BULLET = /^\s*[-*•]\s+/
const HEADING = /^\s*#{1,4}\s+/

/**
 * Runs → blocks, one per line: paragraphs, list items ("- …") and headings
 * ("## …"). Emphasis asterisks are removed; nothing else is interpreted, so
 * model text can never become markup.
 */
export function toBlocks(runs: readonly TextRun[]): TextBlock[] {
  const blocks: TextBlock[] = []
  let current: TextRun[] = []
  const close = () => {
    const first = current.at(0)
    let kind: TextBlock['kind'] = 'p'
    if (first?.t === 'text') {
      if (BULLET.test(first.text)) {
        kind = 'li'
        first.text = first.text.replace(BULLET, '')
      } else if (HEADING.test(first.text)) {
        kind = 'h'
        first.text = first.text.replace(HEADING, '')
      } else first.text = first.text.replace(/^\s+/, '')
    }
    const kept = current.filter((r) => r.t !== 'text' || r.text.length > 0)
    if (kept.some((r) => r.t !== 'text' || r.text.trim().length > 0)) blocks.push({ kind, runs: kept })
    current = []
  }
  for (const run of runs) {
    if (run.t !== 'text') {
      current.push(run)
      continue
    }
    const lines = run.text.replace(/\*\*/g, '').split('\n')
    lines.forEach((line, i) => {
      if (i > 0) close()
      if (line) current.push({ t: 'text', text: line })
    })
  }
  close()
  return blocks
}
