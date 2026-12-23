import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { AiCitation, AiUnverifiedNumeral } from '../../lib/api/ai'
import { SourceChip } from './Sources'
import { toBlocks, toRuns, trimPartialMarker, type TextBlock, type TextRun } from './citations'

/**
 * A numeral the server could not match to a cited value. Underlined in the
 * warning tone and named for assistive tech; colour is not the only signal.
 */
export function FlaggedNumeral({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <mark
      data-flagged-numeral
      title={t('assistant.flagged.one')}
      className="rounded-[2px] bg-[var(--status-warning-soft)] px-0.5 text-[var(--text-primary)] underline decoration-[var(--status-warning)] decoration-dotted decoration-2 underline-offset-4"
    >
      {children}
      <span className="sr-only"> ({t('assistant.flagged.one')})</span>
    </mark>
  )
}

/** The streaming caret: a thin ink bar after the last character. It fades in and out unless motion is reduced. */
export function Caret() {
  return (
    <span
      aria-hidden
      data-ai-caret
      className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[3px] animate-pulse bg-[var(--text-primary)] motion-reduce:animate-none"
    />
  )
}

/** Punctuation that closes a clause, Latin or full-width. */
const CLOSING = /^[.,;:!?。，、；：！？）)”’]+/

function Run({ run, onOpen }: { run: TextRun; onOpen?: () => void }) {
  if (run.t === 'text') return <>{run.text}</>
  if (run.t === 'flag') return <FlaggedNumeral>{run.text}</FlaggedNumeral>
  return <SourceChip n={run.n} citation={run.citation} onOpen={onOpen} />
}

/**
 * CitedText — AI text as plain typography: paragraphs, simple lists, numbered
 * source chips where the text says `[c1]`, and unmatched numerals called out.
 * `caret` shows the streaming caret after the last character.
 */
export default function CitedText({
  text,
  citations,
  unverified,
  caret = false,
  onOpenSource,
  className = '',
}: {
  text: string
  citations: readonly AiCitation[]
  unverified?: readonly AiUnverifiedNumeral[]
  caret?: boolean
  onOpenSource?: () => void
  className?: string
}) {
  const blocks = useMemo(
    () => toBlocks(toRuns(caret ? trimPartialMarker(text) : text, citations, unverified)),
    [text, citations, unverified, caret],
  )
  const groups: Array<{ list: boolean; blocks: TextBlock[] }> = []
  for (const b of blocks) {
    const last = groups.at(-1)
    if (b.kind === 'li' && last?.list) last.blocks.push(b)
    else groups.push({ list: b.kind === 'li', blocks: [b] })
  }
  const lastBlock = blocks.at(-1)
  const inner = (b: TextBlock) => (
    <>
      {b.runs.map((r, i) => {
        if (r.t !== 'cite') {
          // Punctuation already drawn with the chip before it.
          const led = i > 0 && b.runs[i - 1].t === 'cite' && r.t === 'text' ? r.text.replace(CLOSING, '') : null
          return led === null ? <Run key={i} run={r} onOpen={onOpenSource} /> : <span key={i}>{led}</span>
        }
        // The chip never starts a line, and the punctuation after it never does either.
        const next = b.runs.at(i + 1)
        const closing = next?.t === 'text' ? (CLOSING.exec(next.text)?.[0] ?? '') : ''
        return (
          <span key={i} className="whitespace-nowrap">
            {'\u2060'}
            <Run run={r} onOpen={onOpenSource} />
            {closing}
          </span>
        )
      })}
      {caret && b === lastBlock && <Caret />}
    </>
  )
  return (
    <div className={`space-y-2 break-words text-[var(--text-primary)] ${className}`}>
      {groups.map((g, gi) =>
        g.list ? (
          <ul key={gi} className="list-disc space-y-1 pl-4 marker:text-[var(--text-quaternary)]">
            {g.blocks.map((b, i) => (
              <li key={i}>{inner(b)}</li>
            ))}
          </ul>
        ) : (
          g.blocks.map((b, i) =>
            b.kind === 'h' ? (
              <p key={`${gi}-${i}`} className="pt-1 font-semibold">
                {inner(b)}
              </p>
            ) : (
              <p key={`${gi}-${i}`}>{inner(b)}</p>
            ),
          )
        ),
      )}
      {caret && blocks.length === 0 && (
        <p>
          <Caret />
        </p>
      )}
    </div>
  )
}
