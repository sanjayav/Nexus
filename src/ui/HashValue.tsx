import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Copy } from 'lucide-react'
import IconButton from './IconButton'
import Tooltip from './Tooltip'
import { iconSwapVariants } from './motion'
import { notify } from './toast'

export interface HashValueProps {
  /** The full value (SHA-256, signed URL, block hash). Never truncated. */
  value: string
  /** Visible caption above the value, e.g. "Content hash". */
  caption?: ReactNode
  /** Names the copy button for screen readers ("Copy · Block hash"); defaults to the caption when it is text. */
  name?: string
  /**
   * `well` (default) — bordered quiet well, for paper surfaces.
   * `subtle` — tinted well without a border (dense sheets).
   * `plain` — no chrome, inside an already tinted surface.
   */
  tone?: 'well' | 'subtle' | 'plain'
  /** data-testid on the <code> that holds only the value (tests and auditors read it). */
  testId?: string
  className?: string
}

const TONE = {
  well: 'rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2.5',
  subtle: 'rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2',
  plain: '',
} as const

/**
 * HashValue — a hash or token shown in full, in mono, wrapping cleanly, with a
 * copy button (check-mark swap on success, toast on failure). Used wherever the
 * whole value matters: sign-off and published versions, the verify page,
 * ledger blocks, share links.
 */
export default function HashValue({ value, caption, name, tone = 'well', testId, className = '' }: HashValueProps) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    } catch {
      notify.error(t('ui.copy.failed'))
    }
  }
  const accessibleName = name ?? (typeof caption === 'string' ? caption : undefined)
  const copyLabel = accessibleName ? `${t('ui.copy.copy')} · ${accessibleName}` : t('ui.copy.copy')

  return (
    <div className={`${TONE[tone]} ${className}`}>
      {caption && <div className="mb-1 text-caption text-[var(--text-tertiary)]">{caption}</div>}
      <div className="flex items-start gap-2">
        <code
          className="min-w-0 flex-1 break-all font-mono text-caption leading-5 text-[var(--text-primary)]"
          data-testid={testId}
        >
          {value}
        </code>
        <Tooltip content={copied ? t('ui.copy.copied') : t('ui.copy.copy')}>
          <IconButton
            size="xs"
            className="-mr-1 -mt-0.5"
            label={copyLabel}
            onClick={() => void copy()}
            icon={
              <AnimatePresence initial={false} mode="wait">
                <motion.span
                  key={copied ? 'ok' : 'copy'}
                  variants={iconSwapVariants}
                  initial="initial"
                  animate="enter"
                  exit="exit"
                  className="inline-flex"
                >
                  {copied ? <Check className="text-[var(--status-success)]" aria-hidden /> : <Copy aria-hidden />}
                </motion.span>
              </AnimatePresence>
            }
          />
        </Tooltip>
      </div>
    </div>
  )
}
