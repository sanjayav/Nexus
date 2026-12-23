import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, Info } from 'lucide-react'
import { collapseMotion } from '../../../ui/motion'

/**
 * Inline message above an auth form. `danger` is announced as an alert and
 * lands with one short shake; `info` politely. Animates its height so the
 * form below slides instead of jumping.
 */
export default function FormAlert({
  id,
  tone = 'danger',
  children,
  action,
}: {
  id?: string
  tone?: 'danger' | 'info' | 'success'
  children: ReactNode
  action?: ReactNode
}) {
  const palette =
    tone === 'danger'
      ? 'bg-[var(--status-danger-soft)] border-[var(--status-danger-line)] text-[var(--status-danger)]'
      : tone === 'success'
        ? 'bg-[var(--status-success-soft)] border-[var(--status-success-line)] text-[var(--text-secondary)]'
        : 'bg-[var(--status-info-soft)] border-[var(--status-info-line)] text-[var(--text-secondary)]'
  const Icon = tone === 'danger' ? AlertCircle : Info
  return (
    <div
      id={id}
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
      className={`flex items-start gap-2.5 rounded-[var(--radius-lg)] border px-3.5 py-3 text-small ${palette} ${tone === 'danger' ? 'auth-shake' : ''}`}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 flex-shrink-0 ${tone === 'danger' ? '' : 'text-[var(--status-info)]'}`}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p>{children}</p>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  )
}

/** FormAlert that animates in and out as `message` appears or clears. */
export function AnimatedAlert({
  message,
  id,
  tone,
  action,
}: {
  message: ReactNode | null | undefined
  id?: string
  tone?: 'danger' | 'info' | 'success'
  action?: ReactNode
}) {
  return (
    <AnimatePresence initial={false}>
      {message ? (
        <motion.div key="alert" {...collapseMotion}>
          <FormAlert id={id} tone={tone} action={action}>
            {message}
          </FormAlert>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
