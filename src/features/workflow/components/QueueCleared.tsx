import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import SealCheck from '../../../ui/SealCheck'
import { dur, ease } from '../../../ui/motion'

/**
 * "All done" — the end state of a review session: the seal check, one line of
 * what happened and what to do next, on the plain canvas. No card, no
 * illustration; it should read like a stamp at the foot of a page.
 */
export default function QueueCleared({
  title,
  body,
  actions,
  note,
  celebrate = true,
}: {
  title: string
  body: ReactNode
  actions?: ReactNode
  /** Quiet line under the body (e.g. items held back by four-eyes). */
  note?: ReactNode
  /** Ripple on the seal (true after the reviewer cleared it this session). */
  celebrate?: boolean
}) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      role="status"
      aria-live="polite"
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: dur.base, ease: ease.out }}
      className="flex flex-col items-start border-t border-[var(--border-default)] py-10"
    >
      <SealCheck size={40} tone="ink" ripple={celebrate} delay={0.1} label={title} />
      <h2 className="type-h2 mt-4 max-w-md text-balance text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1.5 max-w-md text-pretty text-body text-[var(--text-secondary)]">{body}</p>
      {note && (
        <p className="mt-3 max-w-md text-pretty text-caption text-[var(--text-tertiary)]" data-testid="queue-held-back">
          {note}
        </p>
      )}
      {actions && <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
    </motion.section>
  )
}
