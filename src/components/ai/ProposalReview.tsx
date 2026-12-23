import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import type { AiGeneratedLabel } from '../../lib/api/ai'
import { AiMark, AiMarkInline, Button } from '../../ui'
import { AiLabel } from '../AiLabel'
import { FlaggedNumeral } from './CitedText'
import { SourceChip, SourceList } from './Sources'
import {
  draftRuns,
  draftSources,
  hunksOf,
  proposalProgress,
  type Decision,
  type Decisions,
  type DraftLike,
  type Hunk,
  type HunkRun,
  type ProposalPart,
} from './proposal'

function Runs({ runs }: { runs: readonly HunkRun[] }) {
  return (
    <>
      {runs.map((r, i) =>
        r.t === 'text' ? (
          <span key={i}>{r.text}</span>
        ) : r.t === 'flag' ? (
          <FlaggedNumeral key={i}>{r.text}</FlaggedNumeral>
        ) : (
          <span key={i} className="whitespace-nowrap">
            <span className="tabular-nums">{r.text}</span>
            <SourceChip n={r.n} citation={r.citation} />
          </span>
        ),
      )}
    </>
  )
}

/** Split the whitespace that ends a run list (the blank line after a paragraph) from its content. */
function splitTrailing(runs: readonly HunkRun[]): { body: HunkRun[]; trail: string } {
  const last = runs.at(-1)
  if (!last || last.t !== 'text') return { body: [...runs], trail: '' }
  const trail = /\s+$/.exec(last.text)?.[0] ?? ''
  if (!trail) return { body: [...runs], trail: '' }
  const text = last.text.slice(0, -trail.length)
  return { body: text ? [...runs.slice(0, -1), { t: 'text', text }] : runs.slice(0, -1), trail }
}

const HEADING = /^\s*#{1,3}\s+/

/** Runs → paragraphs (split on blank lines). "## …" opens a heading; emphasis asterisks are dropped. */
function paragraphsOf(runs: readonly HunkRun[]): Array<{ heading: boolean; runs: HunkRun[] }> {
  const out: HunkRun[][] = [[]]
  for (const r of runs) {
    if (r.t !== 'text') {
      ;(out.at(-1) as HunkRun[]).push(r)
      continue
    }
    r.text
      .replace(/\*\*/g, '')
      .split(/\n{2,}/)
      .forEach((part, i) => {
        if (i > 0) out.push([])
        if (part) (out.at(-1) as HunkRun[]).push({ t: 'text', text: part })
      })
  }
  return out
    .filter((p) => p.some((r) => r.t !== 'text' || r.text.trim()))
    .map((p) => {
      const first = p.at(0)
      if (first?.t === 'text' && HEADING.test(first.text))
        return { heading: true, runs: [{ t: 'text' as const, text: first.text.replace(HEADING, '') }, ...p.slice(1)] }
      return { heading: false, runs: p }
    })
}

const REMOVED =
  'rounded-[2px] bg-[var(--bg-tertiary)] text-[var(--text-tertiary)] line-through decoration-[var(--text-tertiary)] decoration-1'

/** A paragraph of the proposal: the parts that read as one block of text. */
type ParagraphPart = { t: 'same'; text: string; key: string } | { t: 'hunk'; hunk: Hunk; key: string }

const BREAK = /\n{2,}/
const ENDS_PARAGRAPH = /\n{2,}\s*$/

/**
 * Parts → paragraphs, split where the text has a blank line, so each
 * paragraph can carry its own list of decisions underneath and the sentence
 * itself is never interrupted by buttons.
 */
function proposalParagraphs(parts: readonly ProposalPart[]): ParagraphPart[][] {
  const out: ParagraphPart[][] = [[]]
  const current = () => out.at(-1) as ParagraphPart[]
  parts.forEach((p, i) => {
    if (p.t === 'hunk') {
      current().push({ t: 'hunk', hunk: p.hunk, key: `h${p.hunk.id}` })
      if (ENDS_PARAGRAPH.test(p.hunk.after || p.hunk.before)) out.push([])
      return
    }
    p.text.split(BREAK).forEach((piece, n) => {
      if (n > 0) out.push([])
      if (piece) current().push({ t: 'same', text: piece, key: `s${i}.${n}` })
    })
  })
  return out.filter((para) => para.some((x) => x.t === 'hunk' || x.text.trim()))
}

/** Whitespace after a hunk, minus a paragraph break (paragraphs are blocks here). */
const inlineTrail = (trail: string) => (trail.includes('\n') ? '' : trail)

/** The small number that ties a change in the text to its row in the list below. */
function HunkIndex({ n }: { n: number }) {
  return (
    <sup
      aria-hidden
      className="ml-0.5 select-none font-mono text-[10px] font-medium leading-none text-[var(--color-accent-strong)]"
    >
      {n}
    </sup>
  )
}

/**
 * One change inside the sentence: what would go (struck through) and what
 * would come (lapis tint), with an unmatched numeral marked in place. No
 * buttons here for keyboard or touch: those are in the paragraph's list. A
 * pointer gets the same two actions floating at the end of the change.
 */
function HunkView({
  hunk,
  decision,
  hot,
  onHot,
  onDecide,
}: {
  hunk: Hunk
  decision: Decision | undefined
  hot: boolean
  onHot: (on: boolean) => void
  onDecide: (d: Decision) => void
}) {
  const { t } = useTranslation()
  const { body, trail } = splitTrailing(hunk.afterRuns)
  if (decision === 'reject')
    return (
      <span data-hunk={hunk.id} data-state="rejected">
        {hunk.before.replace(/\n{2,}\s*$/, '')}
      </span>
    )
  if (decision === 'accept') {
    return (
      <span data-hunk={hunk.id} data-state="accepted">
        <AiMarkInline>
          <Runs runs={body} />
        </AiMarkInline>
        {inlineTrail(trail)}
      </span>
    )
  }
  const flagged = hunk.flagged.length > 0
  return (
    <span
      data-hunk={hunk.id}
      data-state="pending"
      data-flagged={flagged || undefined}
      data-hot={hot || undefined}
      onMouseEnter={() => onHot(true)}
      onMouseLeave={() => onHot(false)}
      className="group/hunk rounded-[2px] data-[hot]:outline data-[hot]:outline-1 data-[hot]:outline-offset-2 data-[hot]:outline-[var(--color-accent-line)]"
    >
      {hunk.before && (
        <del className={REMOVED}>
          <span className="sr-only">{t('assistant.proposal.removed')} </span>
          {hunk.before.replace(/\s+$/, '')}
        </del>
      )}
      {hunk.before && body.length > 0 && ' '}
      {body.length > 0 && (
        <ins className="ai-mark-inline no-underline">
          <span className="sr-only">{t('assistant.proposal.added')} </span>
          <Runs runs={body} />
        </ins>
      )}
      <HunkIndex n={hunk.id + 1} />
      {/* Pointer shortcut. The named buttons for keyboard, touch and assistive tech are in the list below. */}
      <span
        aria-hidden
        data-hunk-hover
        className="absolute z-10 ml-1 hidden -translate-y-1 items-center gap-0.5 whitespace-nowrap rounded-control border border-[var(--border-default)] bg-[var(--bg-elevated)] p-0.5 shadow-overlay [@media(hover:hover)]:group-hover/hunk:inline-flex"
      >
        <Button size="xs" variant="ghost" tabIndex={-1} onClick={() => onDecide('reject')}>
          {t('assistant.proposal.reject')}
        </Button>
        <Button size="xs" variant="secondary" tabIndex={-1} onClick={() => onDecide('accept')}>
          {flagged ? t('assistant.proposal.acceptChecked') : t('assistant.proposal.accept')}
        </Button>
      </span>
      {inlineTrail(trail)}
    </span>
  )
}

const clip = (text: string, max = 48) => {
  const one = text.replace(/\s+/g, ' ').trim()
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one
}

/**
 * The decisions for one paragraph, directly under it: a row per undecided
 * change with its number, what changes (or the warning when a figure matches
 * no approved value) and Reject / Accept. Always present, so the keyboard and
 * touch never depend on hover.
 */
function HunkRows({
  hunks,
  hot,
  onHot,
  onDecide,
}: {
  hunks: readonly Hunk[]
  hot: number | null
  onHot: (id: number | null) => void
  onDecide: (id: number, d: Decision) => void
}) {
  const { t } = useTranslation()
  return (
    <ul className="mt-1.5 border-t border-[var(--color-accent-line)]" aria-label={t('assistant.proposal.changes')}>
      {hunks.map((hunk) => {
        const flagged = hunk.flagged.length > 0
        return (
          <li
            key={hunk.id}
            data-hunk-row={hunk.id}
            data-hot={hot === hunk.id || undefined}
            onMouseEnter={() => onHot(hunk.id)}
            onMouseLeave={() => onHot(null)}
            onFocus={() => onHot(hunk.id)}
            onBlur={() => onHot(null)}
            className="flex min-h-[var(--control-h)] flex-wrap items-center gap-x-2 gap-y-1 border-b border-[var(--color-accent-line)] py-1 text-caption last:border-b-0 data-[hot]:bg-[var(--bg-primary)]"
          >
            <span aria-hidden className="w-4 flex-shrink-0 text-center font-mono text-[var(--color-accent-strong)]">
              {hunk.id + 1}
            </span>
            {flagged ? (
              <span
                role="note"
                data-testid="ai-flagged-hunk"
                className="flex min-w-0 flex-1 basis-48 items-start gap-1.5 text-[var(--text-primary)]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--status-warning)]" aria-hidden />
                <span className="min-w-0">
                  {t('assistant.flagged.hunk', {
                    count: hunk.flagged.length,
                    list: hunk.flagged.join(t('assistant.listSep')),
                  })}
                </span>
              </span>
            ) : (
              <span className="min-w-0 flex-1 basis-32 truncate text-[var(--text-secondary)]" aria-hidden>
                {hunk.before.trim() && (
                  <span className="text-[var(--text-tertiary)] line-through">{clip(hunk.before, 28)}</span>
                )}
                {hunk.before.trim() && hunk.after.trim() && ' → '}
                {hunk.after.trim() && clip(hunk.after)}
              </span>
            )}
            <span className="ml-auto inline-flex flex-shrink-0 items-center gap-1">
              <Button
                size="xs"
                variant="ghost"
                data-hunk-action="reject"
                onClick={() => onDecide(hunk.id, 'reject')}
                aria-label={t('assistant.proposal.rejectHunk', { n: hunk.id + 1 })}
              >
                {t('assistant.proposal.reject')}
              </Button>
              <Button
                size="xs"
                variant="secondary"
                data-hunk-action="accept"
                onClick={() => onDecide(hunk.id, 'accept')}
                aria-label={
                  flagged
                    ? t('assistant.proposal.acceptCheckedHunk', { n: hunk.id + 1 })
                    : t('assistant.proposal.acceptHunk', { n: hunk.id + 1 })
                }
              >
                {flagged ? t('assistant.proposal.acceptChecked') : t('assistant.proposal.accept')}
              </Button>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** The label row every piece of AI text carries: the statutory label and, quietly, the model. */
function LabelRow({ meta }: { meta: AiGeneratedLabel }) {
  return <AiLabel meta={meta} />
}

/**
 * ProposalReview — an AI proposal inside the user's text. Unchanged text
 * reads as normal and every sentence stays whole: a change shows what would
 * go (struck through, grey) and what would come (lapis tint) in place, with
 * a small number. Under each paragraph, one row per undecided change carries
 * Reject / Accept (a pointer also gets them floating at the change), and a
 * bar follows the scroll: "n of m · Reject all · Accept all".
 *
 * A numeral the server could not match to an approved value is marked inside
 * the sentence; the warning sits in that change's row below the paragraph.
 * Such a change is skipped by "Accept all" and can only be accepted on its
 * own with the explicitly worded button. `onFinish` fires once every hunk is
 * decided.
 */
export function ProposalReview({
  parts,
  decisions,
  onDecide,
  onAll,
  onFinish,
  meta,
  draft,
  busy = false,
  className = '',
}: {
  parts: readonly ProposalPart[]
  decisions: Decisions
  onDecide: (id: number, decision: Decision) => void
  onAll: (decision: Decision) => void
  onFinish: () => void
  meta: AiGeneratedLabel
  draft: DraftLike
  busy?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  /** The change under the pointer or focus: its text and its row light up together. */
  const [hot, setHot] = useState<number | null>(null)
  const progress = proposalProgress(parts, decisions)
  const hunks = hunksOf(parts)
  const current = hunks.findIndex((h) => !decisions[h.id])

  // Every hunk decided: hand the result back.
  const finished = progress.total > 0 && progress.pending === 0
  const finish = useRef(onFinish)
  finish.current = onFinish
  useEffect(() => {
    if (finished) finish.current()
  }, [finished])

  // After a decision, focus moves to the next undecided change's row.
  const focusNext = () =>
    requestAnimationFrame(() => {
      root.current?.querySelector<HTMLElement>('[data-hunk-row] [data-hunk-action="accept"]')?.focus()
    })
  const decide = (id: number, d: Decision) => {
    setHot(null)
    onDecide(id, d)
    focusNext()
  }

  return (
    <div ref={root} className={`relative ${className}`} data-testid="ai-proposal">
      <AiMark as="section" aria-label={t('assistant.proposal.title')} label={<LabelRow meta={meta} />}>
        <div className="space-y-3 break-words text-small leading-[1.7] text-[var(--text-primary)]">
          {proposalParagraphs(parts).map((para) => {
            const pending = para.flatMap((x) => (x.t === 'hunk' && !decisions[x.hunk.id] ? [x.hunk] : []))
            return (
              <div key={para[0].key} data-proposal-paragraph>
                <p className="relative whitespace-pre-wrap">
                  {para.map((x) =>
                    x.t === 'same' ? (
                      <span key={x.key}>{x.text}</span>
                    ) : (
                      <HunkView
                        key={x.key}
                        hunk={x.hunk}
                        decision={decisions[x.hunk.id]}
                        hot={hot === x.hunk.id}
                        onHot={(on) => setHot(on ? x.hunk.id : null)}
                        onDecide={(d) => decide(x.hunk.id, d)}
                      />
                    ),
                  )}
                </p>
                {pending.length > 0 && <HunkRows hunks={pending} hot={hot} onHot={setHot} onDecide={decide} />}
              </div>
            )
          })}
        </div>
        <SourceList sources={draftSources(draft)} className="mt-3" />
      </AiMark>
      <div className="sticky bottom-2 z-10 mt-2 flex justify-center">
        <div
          role="toolbar"
          aria-label={t('assistant.proposal.bar')}
          className="inline-flex items-center gap-1 rounded-float border border-[var(--border-default)] bg-[var(--bg-primary)] py-1 pl-3 pr-1 shadow-overlay"
        >
          <span className="text-caption tabular-nums text-[var(--text-secondary)]" aria-live="polite">
            {t('assistant.proposal.position', {
              n: current === -1 ? progress.total : current + 1,
              total: progress.total,
            })}
            {progress.pendingFlagged > 0 && (
              <span className="text-[var(--status-warning)]">
                {' · '}
                {t('assistant.proposal.needsCheck', { count: progress.pendingFlagged })}
              </span>
            )}
          </span>
          <span className="mx-1 h-4 w-px bg-[var(--border-default)]" aria-hidden />
          <Button size="sm" variant="ghost" onClick={() => onAll('reject')} disabled={busy}>
            {t('assistant.proposal.rejectAll')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => onAll('accept')}
            disabled={busy || progress.pending === progress.pendingFlagged}
          >
            {t('assistant.proposal.acceptAll')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * DraftPreview — a whole AI draft shown on its own (nothing to compare it
 * with): the labelled text with its cited figures, unmatched numerals called
 * out, the sources, and what it was grounded in. Callers put their actions
 * (insert, copy, discard) in `footer`.
 */
export function DraftPreview({
  draft,
  meta,
  aside,
  grounding,
  footer,
  className = '',
}: {
  draft: DraftLike
  meta: AiGeneratedLabel
  aside?: ReactNode
  grounding?: { reportingYear: number | null; sources: number }
  footer?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const flagged = draft.numerals.unverified.length
  return (
    <AiMark as="section" label={<LabelRow meta={meta} />} aside={aside} className={className} data-testid="ai-draft">
      <div className="space-y-3 break-words text-body leading-[1.7] text-[var(--text-primary)]">
        {draft.text.trim() ? (
          paragraphsOf(draftRuns(draft)).map((p, i) =>
            p.heading ? (
              <h3 key={i} className="type-h3 pt-1 text-[var(--text-primary)]">
                <Runs runs={p.runs} />
              </h3>
            ) : (
              <p key={i} className="whitespace-pre-wrap">
                <Runs runs={p.runs} />
              </p>
            ),
          )
        ) : (
          <p className="text-[var(--text-tertiary)]">{t('assistant.draft.empty')}</p>
        )}
      </div>
      {flagged > 0 && (
        <p
          role="note"
          data-testid="ai-flagged-summary"
          className="mt-3 flex items-start gap-2 border-l-2 border-[var(--status-warning)] bg-[var(--status-warning-soft)] py-1.5 pl-2 pr-2 text-caption text-[var(--text-primary)]"
        >
          <AlertTriangle className="mt-px h-3.5 w-3.5 flex-shrink-0 text-[var(--status-warning)]" aria-hidden />
          <span>
            {t('assistant.flagged.summary', {
              count: flagged,
              list: draft.numerals.unverified.map((u) => u.text).join(t('assistant.listSep')),
            })}
          </span>
        </p>
      )}
      <SourceList sources={draftSources(draft)} className="mt-3" />
      {grounding && (
        <p className="mt-2 text-caption text-[var(--text-tertiary)]">
          {grounding.sources > 0
            ? t('assistant.draft.grounded', { count: grounding.sources, year: grounding.reportingYear ?? '' })
            : t('assistant.draft.ungrounded')}
        </p>
      )}
      {footer && <div className="mt-3 flex flex-wrap items-center gap-2">{footer}</div>}
    </AiMark>
  )
}
