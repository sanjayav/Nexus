import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { buttonClass } from '../../../ui'

export type SubmitState = 'idle' | 'loading' | 'success'

interface AuthSubmitProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode
  /** idle → loading (spinner beside the label) → success (a tick draws itself; `doneLabel` replaces the label). */
  state?: SubmitState
  doneLabel?: ReactNode
  size?: 'lg' | 'xl'
}

const swap = {
  initial: { opacity: 0, y: 8, filter: 'blur(3px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: -8, filter: 'blur(3px)' },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
}

/**
 * The primary action of every pre-login form. The kit's ink button with three
 * states that cross-fade in place: the label, the label with a spinner, then a
 * tick that draws itself before the page moves on. The button is unavailable
 * (and announced busy) while it works, and never changes width.
 */
export default function AuthSubmit({
  children,
  state = 'idle',
  doneLabel,
  size = 'xl',
  disabled,
  className = '',
  type = 'submit',
  ...rest
}: AuthSubmitProps) {
  return (
    <button
      type={type}
      {...rest}
      disabled={disabled || state !== 'idle'}
      aria-busy={state === 'loading' || undefined}
      data-state={state}
      className={buttonClass({ variant: 'primary', size, fullWidth: true, className: `auth-submit ${className}` })}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={state} className="inline-flex items-center gap-2" {...swap}>
          {state === 'loading' && (
            <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin [animation-duration:700ms]" aria-hidden />
          )}
          {state === 'success' && (
            <svg className="auth-tick h-4 w-4 flex-shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path
                d="M3 8.5l3.2 3.2L13 4.8"
                pathLength={1}
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <span>{state === 'success' && doneLabel ? doneLabel : children}</span>
        </motion.span>
      </AnimatePresence>
    </button>
  )
}
