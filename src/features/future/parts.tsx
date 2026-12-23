import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { animate, motion } from 'framer-motion'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { EASE, useStage } from './stage'

/**
 * Presentational pieces shared by the six stage canvases. A stage never keeps
 * time: it reads the beat from `StageContext` and shows what that beat has
 * revealed. Everything reserves its final size from the first frame, so the
 * canvas fills in without moving.
 */

/**
 * Shows its children from beat `at` on: a fade with an 8 px rise. Hidden
 * content keeps its place in the layout and is removed from the tab order and
 * the accessibility tree until its beat.
 */
export function Reveal({
  at,
  delay = 0,
  className = '',
  children,
}: {
  at: number
  /** Seconds after the beat, to stagger siblings (keep under 0.4). */
  delay?: number
  className?: string
  children: ReactNode
}) {
  const { beat, instant } = useStage()
  const shown = beat >= at
  return (
    <motion.div
      data-beat={at}
      data-shown={shown}
      aria-hidden={shown ? undefined : true}
      initial={false}
      animate={shown ? { opacity: 1, transform: 'translateY(0px)' } : { opacity: 0, transform: 'translateY(8px)' }}
      transition={instant ? { duration: 0 } : { duration: 0.36, ease: EASE, delay: shown ? delay : 0 }}
      style={{ visibility: shown ? 'visible' : 'hidden' }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/** A status mark: an empty ring that becomes a drawn check when `on`. */
export function Tick({
  on,
  size = 16,
  delay = 0,
  className = '',
}: {
  on: boolean
  size?: number
  /** Seconds to wait before drawing, to tick a list off one by one. */
  delay?: number
  className?: string
}) {
  const { instant } = useStage()
  const draw = instant ? { duration: 0 } : { duration: 0.32, ease: EASE, delay: on ? delay : 0 }
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      width={size}
      height={size}
      data-tick={on ? 'on' : 'off'}
      className={`flex-shrink-0 ${className}`}
    >
      <circle cx="8" cy="8" r="7" fill="none" stroke="var(--border-strong)" strokeWidth="1" />
      <motion.circle
        cx="8"
        cy="8"
        r="7"
        fill="var(--color-accent)"
        initial={false}
        animate={{ opacity: on ? 1 : 0 }}
        transition={draw}
      />
      <motion.path
        d="M4.9 8.3l2.1 2.1 4.2-4.6"
        fill="none"
        stroke="var(--bg-primary)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={false}
        animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
        transition={draw}
      />
    </svg>
  )
}

/** A small spinner for the item the agent is working on right now. */
export function Working({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`fr-spin inline-block h-3.5 w-3.5 flex-shrink-0 rounded-full border-[1.5px] border-[var(--border-strong)] border-t-[var(--color-accent)] ${className}`}
    />
  )
}

/**
 * A number that counts up to `value` once `active`. The final value is what
 * React renders (and what tests and assistive tech read); the count is painted
 * over it for the visitor's eyes only.
 */
export function CountUp({
  value,
  format,
  active,
  seconds = 1.1,
  className = '',
}: {
  value: number
  format: (n: number) => string
  active: boolean
  seconds?: number
  className?: string
}) {
  const { instant, speed } = useStage()
  const node = useRef<HTMLSpanElement>(null)
  const formatRef = useRef(format)
  formatRef.current = format
  const final = format(value)
  const run = active && !instant

  useLayoutEffect(() => {
    const el = node.current
    if (!el || !run) return
    el.textContent = formatRef.current(0)
    const controls = animate(0, value, {
      duration: seconds / speed,
      ease: EASE,
      onUpdate: (v) => {
        el.textContent = formatRef.current(v)
      },
    })
    return () => {
      controls.stop()
      el.textContent = formatRef.current(value)
    }
    // Speed changes mid-count are ignored on purpose: the count is a second long.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, value, seconds])

  return (
    <span className={`tabular-nums ${className}`}>
      <span ref={node} aria-hidden>
        {final}
      </span>
      <span className="sr-only">{final}</span>
    </span>
  )
}

const TOKEN =
  /(\[\d+\]|\s+|[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]+|\[)/g
const STREAM_STEP_MS = 40

/**
 * Text that streams in token by token (a word, or one Han character) once
 * `active`. The whole paragraph is laid out from the start and the part not
 * yet written is invisible, so lines never reflow while it streams. `[n]`
 * tokens are citations, rendered by `citation`.
 */
export function StreamText({
  text,
  active,
  ms,
  citation,
  still = false,
  className = '',
}: {
  text: string
  active: boolean
  /** Show the finished text at once (a language switch is not a second draft). */
  still?: boolean
  /** Time to write the whole text at 1× (ms). */
  ms: number
  citation: (n: number) => ReactNode
  className?: string
}) {
  const { instant, playing, settled, speed } = useStage()
  const tokens = useMemo(() => text.match(TOKEN) ?? [], [text])
  const total = tokens.length
  const whole = instant || still || settled
  const [written, setWritten] = useState(0)

  // Not yet its beat: empty. Stepping, a language switch or reduced motion: the finished text.
  useEffect(() => {
    if (!active) setWritten(0)
    else if (whole) setWritten(total)
  }, [active, whole, total])

  const finished = written >= total
  const streaming = active && !whole && !finished
  useEffect(() => {
    if (!streaming || !playing) return
    const step = Math.max(1, Math.ceil(total / Math.max(1, ms / speed / STREAM_STEP_MS)))
    const id = window.setInterval(() => setWritten((w) => Math.min(total, w + step)), STREAM_STEP_MS)
    return () => window.clearInterval(id)
  }, [streaming, playing, total, ms, speed])

  const shown = !active ? 0 : whole ? total : written
  const done = active && shown >= total
  const render = (list: string[], from: number) =>
    list.map((tok, i) => {
      const cite = /^\[(\d+)\]$/.exec(tok)
      return cite ? <span key={from + i}>{citation(Number(cite[1]))}</span> : tok
    })

  return (
    <p className={className} data-stream={done ? 'done' : active ? 'writing' : 'waiting'}>
      <span>{render(tokens.slice(0, shown), 0)}</span>
      {streaming && <span aria-hidden className="fr-caret" />}
      <span aria-hidden={shown < total ? true : undefined} className="invisible">
        {render(tokens.slice(shown), shown)}
      </span>
    </p>
  )
}

/** A titled group inside a canvas: a quiet label above its content. */
export function Group({
  label,
  aside,
  children,
  className = '',
}: {
  label: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={className}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h3 className="text-caption font-medium text-[var(--text-tertiary)]">{label}</h3>
        {aside && <div className="text-caption text-[var(--text-tertiary)]">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** A year-on-year change: sign, figure and arrow in ink (never red or green). */
export function Change({ pct, format }: { pct: number; format: (n: number) => string }) {
  const up = pct > 0
  return (
    <span className="inline-flex items-center gap-1 tabular-nums text-[var(--text-secondary)]">
      {up ? <ArrowUpRight aria-hidden className="h-3 w-3" /> : <ArrowDownRight aria-hidden className="h-3 w-3" />}
      {format(pct)}
    </span>
  )
}
