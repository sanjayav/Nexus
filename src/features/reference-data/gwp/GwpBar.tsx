import { motion, useReducedMotion } from 'framer-motion'
import { useFmt } from '../../../lib/fmt'
import { barGrow, staggerDelay } from '../../../ui/motion'
import { logShare } from './data'

/** Value + log-scale bar (0.02 … 25,200 spans six orders of magnitude). One hue: magnitude, not status. */
export default function GwpBar({ value, max, index }: { value: number; max: number; index: number }) {
  const f = useFmt()
  const reduce = useReducedMotion()
  const pct = logShare(value, max)
  return (
    <span className="flex min-w-[200px] items-center gap-3">
      <span className="w-[4.5rem] whitespace-nowrap text-right font-medium tabular-nums text-[var(--text-primary)]">
        {f.number(value, { maxFraction: 3 })}
      </span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-tertiary)]" aria-hidden>
        <motion.span
          className="block h-full rounded-full bg-[var(--color-signal)]"
          {...(reduce
            ? { style: { width: `${pct}%` } }
            : { ...barGrow(pct, staggerDelay(index)), style: { ...barGrow(pct).style, width: '100%' } })}
        />
      </span>
    </span>
  )
}
