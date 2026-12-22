/**
 * An AI draft as a proposal against the user's text: the parts that stay,
 * and hunks (a removed piece and what replaces it) the user accepts or
 * rejects one by one. Pure functions; ProposalReview draws them.
 *
 *   - Small edits (rewrite, more formal) are compared word by word.
 *   - When little survives (shorten, translate) the comparison is by
 *     paragraph, so the user is not handed confetti.
 *   - With no original (draft from nothing) every paragraph is a hunk.
 *
 * Cited figures and numerals the server could not match to a source keep
 * their place inside each hunk: a cited value is never split by a hunk
 * boundary, and a hunk knows how many unmatched numerals it carries.
 */
import type { AiCitation, AiDraftSegment, AiNumeralCheck } from '../../lib/api/ai'

export interface DraftLike {
  text: string
  segments: AiDraftSegment[]
  citations: AiCitation[]
  numerals: AiNumeralCheck
}

export type HunkRun =
  | { t: 'text'; text: string }
  | { t: 'cite'; text: string; n: number; citation: AiCitation }
  | { t: 'flag'; text: string }

export interface Hunk {
  id: number
  /** The user's text this hunk replaces ('' = pure addition). */
  before: string
  /** The proposed text ('' = pure removal). */
  after: string
  afterRuns: HunkRun[]
  /** Numerals in `after` that match no cited value. */
  flagged: string[]
}

export type ProposalPart = { t: 'same'; text: string } | { t: 'hunk'; hunk: Hunk }
export type Decision = 'accept' | 'reject'
export type Decisions = Readonly<Record<number, Decision | undefined>>

interface Mark {
  start: number
  end: number
  run: HunkRun
}

/** Cited values and unmatched numerals as ranges of `draft.text`. */
function marksOf(draft: DraftLike): Mark[] {
  const marks: Mark[] = []
  const numbers = new Map<string, number>()
  const byKey = new Map(draft.citations.map((c) => [c.key, c]))
  let at = 0
  for (const seg of draft.segments) {
    if (seg.t === 'cite') {
      const citation = byKey.get(seg.key)
      if (citation) {
        if (!numbers.has(seg.key)) numbers.set(seg.key, numbers.size + 1)
        marks.push({
          start: at,
          end: at + seg.text.length,
          run: { t: 'cite', text: seg.text, n: numbers.get(seg.key) as number, citation },
        })
      }
    }
    at += seg.text.length
  }
  for (const u of draft.numerals.unverified) {
    if (u.start < 0 || u.end > draft.text.length || u.end <= u.start) continue
    if (marks.some((m) => u.start < m.end && m.start < u.end)) continue
    marks.push({ start: u.start, end: u.end, run: { t: 'flag', text: draft.text.slice(u.start, u.end) } })
  }
  return marks.sort((a, b) => a.start - b.start)
}

/** The whole draft as runs (no comparison): for showing a draft on its own. */
export function draftRuns(draft: DraftLike): HunkRun[] {
  return runsBetween(draft.text, marksOf(draft), 0, draft.text.length)
}

/** The sources a draft cites, numbered as its runs number them. */
export function draftSources(draft: DraftLike): Array<{ n: number; citation: AiCitation }> {
  const seen = new Map<string, { n: number; citation: AiCitation }>()
  for (const m of marksOf(draft)) {
    if (m.run.t === 'cite' && !seen.has(m.run.citation.key))
      seen.set(m.run.citation.key, { n: m.run.n, citation: m.run.citation })
  }
  return [...seen.values()].sort((a, b) => a.n - b.n)
}

function runsBetween(text: string, marks: readonly Mark[], start: number, end: number): HunkRun[] {
  const runs: HunkRun[] = []
  let at = start
  for (const m of marks) {
    if (m.end <= start || m.start >= end) continue
    if (m.start > at) runs.push({ t: 'text', text: text.slice(at, m.start) })
    runs.push(m.run)
    at = Math.max(at, m.end)
  }
  if (at < end) runs.push({ t: 'text', text: text.slice(at, end) })
  return runs
}

interface Token {
  text: string
  start: number
}

const WORD = /\p{Script=Han}|[\p{L}\p{N}]+(?:[.,'’-][\p{L}\p{N}]+)*%?|\s+|./gsu

/** Words, single Han characters, whitespace runs and punctuation; a marked range is one token. */
function tokenize(text: string, marks: readonly Mark[] = []): Token[] {
  const out: Token[] = []
  let at = 0
  const plain = (from: number, to: number) => {
    for (const m of text.slice(from, to).matchAll(WORD)) out.push({ text: m[0], start: from + m.index })
  }
  for (const m of marks) {
    if (m.start < at) continue
    plain(at, m.start)
    out.push({ text: text.slice(m.start, m.end), start: m.start })
    at = m.end
  }
  plain(at, text.length)
  return out
}

interface Paragraph {
  /** The paragraph with the blank line(s) that follow it. */
  text: string
  start: number
}

function paragraphs(text: string): Paragraph[] {
  const out: Paragraph[] = []
  let at = 0
  for (const m of text.matchAll(/\n{2,}/g)) {
    const end = m.index + m[0].length
    out.push({ text: text.slice(at, end), start: at })
    at = end
  }
  if (at < text.length) out.push({ text: text.slice(at), start: at })
  return out
}

type Op = { op: 'eq' | 'del' | 'ins'; a?: Token; b?: Token }

/** Longest-common-subsequence diff of two token lists. */
function diffTokens(a: readonly Token[], b: readonly Token[]): Op[] {
  const n = a.length
  const m = b.length
  const w = m + 1
  const table = new Uint16Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * w + j] =
        a[i].text === b[j].text
          ? table[(i + 1) * w + j + 1] + 1
          : Math.max(table[(i + 1) * w + j], table[i * w + j + 1])
    }
  }
  const ops: Op[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i].text === b[j].text) ops.push({ op: 'eq', a: a[i++], b: b[j++] })
    else if (table[(i + 1) * w + j] >= table[i * w + j + 1]) ops.push({ op: 'del', a: a[i++] })
    else ops.push({ op: 'ins', b: b[j++] })
  }
  while (i < n) ops.push({ op: 'del', a: a[i++] })
  while (j < m) ops.push({ op: 'ins', b: b[j++] })
  return ops
}

/** Above this many table cells the word comparison is skipped for the paragraph one. */
const MAX_CELLS = 4_000_000
/** Below this share of surviving text a word diff is noise: compare paragraphs instead. */
const MIN_KEPT = 0.4

/** Unchanged text up to this long between two changes is absorbed into one hunk. */
const JOIN_CHARS = 24
const joins = (same: string) => same.trim().length <= JOIN_CHARS && !/[.!?。！？；;\n]/.test(same)

interface RawHunk {
  before: string
  after: string
  /** Range of `after` in the draft text. */
  start: number
  end: number
}
type RawPart = { same: string } | RawHunk

const isHunk = (p: RawPart): p is RawHunk => 'before' in p

function wordParts(original: string, draft: DraftLike, marks: readonly Mark[]): RawPart[] | null {
  const a = tokenize(original)
  const b = tokenize(draft.text, marks)
  if (a.length * b.length > MAX_CELLS) return null
  const ops = diffTokens(a, b)
  let kept = 0
  for (const o of ops) if (o.op === 'eq') kept += (o.a as Token).text.length
  if (kept / Math.max(original.length, draft.text.length, 1) < MIN_KEPT) return null

  const parts: RawPart[] = []
  let cursor = 0 // position in the draft text
  for (const o of ops) {
    const last = parts.at(-1)
    if (o.op === 'eq') {
      const text = (o.b as Token).text
      cursor = (o.b as Token).start + text.length
      if (last && !isHunk(last)) last.same += text
      else parts.push({ same: text })
      continue
    }
    const hunk = last && isHunk(last) ? last : { before: '', after: '', start: cursor, end: cursor }
    if (hunk !== last) parts.push(hunk)
    if (o.op === 'del') hunk.before += (o.a as Token).text
    else {
      hunk.after += (o.b as Token).text
      hunk.end = (o.b as Token).start + (o.b as Token).text.length
      cursor = hunk.end
    }
  }
  // Changes a few words apart inside one sentence read as one change: the user decides per clause, not per word.
  const merged: RawPart[] = []
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k]
    const prev = merged.at(-1)
    const next = parts.at(k + 1)
    if (!isHunk(p) && prev && isHunk(prev) && next && isHunk(next) && joins(p.same)) {
      prev.before += p.same + next.before
      prev.after += p.same + next.after
      prev.end = next.end
      k++
      continue
    }
    merged.push(p)
  }
  return merged
}

function paragraphParts(original: string, draft: DraftLike): RawPart[] {
  const b = paragraphs(draft.text)
  if (!original.trim())
    return b.map((p) => ({ before: '', after: p.text, start: p.start, end: p.start + p.text.length }))
  const a = paragraphs(original)
  if (a.length !== b.length || a.length === 0)
    return [{ before: original, after: draft.text, start: 0, end: draft.text.length }]
  return a.map((p, i) => {
    const q = b[i]
    return p.text === q.text
      ? { same: p.text }
      : { before: p.text, after: q.text, start: q.start, end: q.start + q.text.length }
  })
}

/**
 * Compare `original` (the user's text; '' when drafting from nothing) with a
 * draft. `by: 'paragraph'` skips the word comparison (translations).
 */
export function buildProposal(original: string, draft: DraftLike, by: 'auto' | 'paragraph' = 'auto'): ProposalPart[] {
  const marks = marksOf(draft)
  const raw =
    (by === 'auto' && original.trim() ? wordParts(original, draft, marks) : null) ?? paragraphParts(original, draft)
  let id = 0
  return raw
    .filter((p) => (isHunk(p) ? p.before !== '' || p.after !== '' : p.same !== ''))
    .map((p): ProposalPart => {
      if (!isHunk(p)) return { t: 'same', text: p.same }
      const afterRuns = runsBetween(draft.text, marks, p.start, p.end)
      return {
        t: 'hunk',
        hunk: {
          id: id++,
          before: p.before,
          after: p.after,
          afterRuns,
          flagged: afterRuns.filter((r) => r.t === 'flag').map((r) => r.text),
        },
      }
    })
}

export const hunksOf = (parts: readonly ProposalPart[]): Hunk[] =>
  parts.flatMap((p) => (p.t === 'hunk' ? [p.hunk] : []))

/** The text after the user's decisions. An undecided hunk keeps the user's own text. */
export function resolveProposal(parts: readonly ProposalPart[], decisions: Decisions): string {
  return parts
    .map((p) => (p.t === 'same' ? p.text : decisions[p.hunk.id] === 'accept' ? p.hunk.after : p.hunk.before))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
}

export interface ProposalProgress {
  total: number
  accepted: number
  rejected: number
  pending: number
  /** Undecided hunks that carry an unmatched numeral: "Accept all" leaves them for the user. */
  pendingFlagged: number
  /** Accepted hunks that carry an unmatched numeral. */
  acceptedFlagged: number
}

export function proposalProgress(parts: readonly ProposalPart[], decisions: Decisions): ProposalProgress {
  const out: ProposalProgress = {
    total: 0,
    accepted: 0,
    rejected: 0,
    pending: 0,
    pendingFlagged: 0,
    acceptedFlagged: 0,
  }
  for (const h of hunksOf(parts)) {
    out.total++
    const d = decisions[h.id]
    if (d === 'accept') {
      out.accepted++
      if (h.flagged.length > 0) out.acceptedFlagged++
    } else if (d === 'reject') out.rejected++
    else {
      out.pending++
      if (h.flagged.length > 0) out.pendingFlagged++
    }
  }
  return out
}

/** Decide every undecided hunk. Accepting skips hunks with an unmatched numeral: those are never accepted in bulk. */
export function decideAll(parts: readonly ProposalPart[], decisions: Decisions, decision: Decision): Decisions {
  const next: Record<number, Decision | undefined> = { ...decisions }
  for (const h of hunksOf(parts)) {
    if (next[h.id]) continue
    if (decision === 'accept' && h.flagged.length > 0) continue
    next[h.id] = decision
  }
  return next
}
