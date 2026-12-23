import { AnimatePresence, motion } from 'framer-motion'
import { forwardRef, useId, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronUp, CornerUpLeft, MessageSquare, XCircle } from 'lucide-react'
import { Button, Kbd, SealCheck, Tooltip } from '../../../ui'
import { collapseMotion, iconSwapVariants } from '../../../ui/motion'
import type { DecisionAction, DecisionPhase } from '../queue/kinds'

export type { DecisionAction, DecisionPhase }

/**
 * Sticky decision bar for the review / approval queues. It sits at the bottom
 * of the viewport while the detail pane is on screen, so the decision is never
 * a scroll away from the evidence.
 *
 *   A — pass / approve · R — return with comment · J / K — next / previous · C — comment
 *
 * A return or reject needs a comment: the check runs inline (the field turns
 * red and says why) instead of a browser alert.
 *
 * Below `lg` the bar floats over the page, so it stays two rows high: the
 * comment field is closed until the reviewer opens it, has typed something,
 * or a decision asks for a comment.
 */
export interface DecisionBarProps {
  passLabel: string
  returnLabel: string
  /** Optional third action (approval queue: reject back to the contributor). */
  rejectLabel?: string
  comment: string
  onComment: (v: string) => void
  commentError: string | null
  commentPlaceholder: string
  index: number
  total: number
  onPrev: () => void
  onNext: () => void
  phase: DecisionPhase | null
  onPass: () => void
  onReturn: () => void
  onReject?: () => void
}

const DecisionBar = forwardRef<HTMLTextAreaElement, DecisionBarProps>(function DecisionBar(
  {
    passLabel,
    returnLabel,
    rejectLabel,
    comment,
    onComment,
    commentError,
    commentPlaceholder,
    index,
    total,
    onPrev,
    onNext,
    phase,
    onPass,
    onReturn,
    onReject,
  },
  ref,
) {
  const { t } = useTranslation()
  const fieldId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => field.current as HTMLTextAreaElement)
  const [opened, setOpened] = useState(false)
  // Small screens only; from `lg` the field is always on show.
  const fieldOpen = opened || comment.length > 0 || !!commentError
  const errId = useId()
  const busy = !!phase
  const sealed = phase?.stage === 'sealed' && phase.action === 'pass'
  const working = (a: DecisionAction) => phase?.action === a && phase.stage === 'busy'
  const passIcon = sealed ? 'seal' : working('pass') ? 'busy' : 'idle'

  return (
    <>
      {/* Mobile: the bar is fixed to the viewport bottom; this spacer keeps the last content reachable. */}
      <div className={`lg:hidden ${onReject ? 'h-[168px]' : 'h-[128px]'}`} aria-hidden />
      <div
        className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(8px,env(safe-area-inset-bottom))] lg:sticky lg:inset-x-auto lg:bottom-0 lg:z-20 lg:mt-5 lg:px-0 lg:pb-0"
        role="region"
        aria-label={t('reviewUi.decision.region')}
      >
        <div className="rounded-float border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-overlay)] lg:rounded-none lg:border-x-0 lg:border-b-0 lg:bg-[var(--bg-panel)] lg:px-0 lg:pb-3 lg:pt-4 lg:shadow-none">
          <label htmlFor={fieldId} className="sr-only">
            {t('reviewUi.decision.commentLabel')}
          </label>
          <textarea
            id={fieldId}
            ref={field}
            value={comment}
            onChange={(e) => onComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur()
            }}
            rows={1}
            placeholder={commentPlaceholder}
            aria-invalid={!!commentError}
            aria-describedby={commentError ? errId : undefined}
            disabled={busy}
            className={`${fieldOpen ? 'mb-3 block' : 'hidden'} lg:mb-0 lg:block w-full min-h-[40px] max-h-40 px-3 py-2 rounded-control border bg-[var(--bg-primary)] text-small text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none resize-none transition-[border-color,box-shadow,height] duration-fast focus:h-20 ${
              commentError
                ? 'border-[var(--status-danger)] shadow-[0_0_0_3px_var(--status-danger-soft)]'
                : 'border-[var(--border-strong)] focus:border-[var(--border-focus)] focus:shadow-[0_0_0_3px_var(--color-accent-tint)]'
            } ${comment ? 'h-20' : ''}`}
          />
          <AnimatePresence initial={false}>
            {commentError && (
              <motion.p
                id={errId}
                role="alert"
                {...collapseMotion}
                className="text-caption text-[var(--status-danger)] overflow-hidden"
              >
                <span className="block pt-1.5">{commentError}</span>
              </motion.p>
            )}
          </AnimatePresence>

          <div className="flex flex-col gap-2 lg:mt-3 lg:gap-3">
            <div className="flex items-center gap-1.5 text-caption text-[var(--text-tertiary)]">
              <NavBtn onClick={onPrev} disabled={busy || index <= 0} label={t('reviewUi.decision.prev')} kbd="K">
                <ChevronUp className="w-4 h-4" />
              </NavBtn>
              <NavBtn
                onClick={onNext}
                disabled={busy || index >= total - 1}
                label={t('reviewUi.decision.next')}
                kbd="J"
              >
                <ChevronDown className="w-4 h-4" />
              </NavBtn>
              <span className="ml-1 tabular-nums whitespace-nowrap">
                {t('reviewUi.decision.position', { index: index + 1, total })}
              </span>
              <button
                type="button"
                aria-expanded={fieldOpen}
                aria-controls={fieldId}
                disabled={busy}
                onClick={() => {
                  setOpened(true)
                  requestAnimationFrame(() => field.current?.focus())
                }}
                className={`ml-auto h-8 items-center gap-1.5 rounded-control px-2 text-small text-[var(--text-secondary)] transition-colors duration-micro hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 lg:hidden ${fieldOpen ? 'hidden' : 'inline-flex'}`}
              >
                <MessageSquare className="h-4 w-4" aria-hidden />
                {t('reviewUi.decision.addComment')}
              </button>
              <span className="ml-auto hidden items-center gap-1 whitespace-nowrap lg:inline-flex">
                <Kbd>C</Kbd> {t('workflowQueue.keys.comment')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {onReject && rejectLabel && (
                <Button
                  variant="ghost"
                  onClick={onReject}
                  disabled={busy}
                  loading={working('reject')}
                  icon={<XCircle className="w-4 h-4" />}
                  className="!text-[var(--status-danger)] hover:!bg-[var(--status-danger-soft)]"
                >
                  {rejectLabel}
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={onReturn}
                disabled={busy}
                loading={working('return')}
                aria-keyshortcuts="R"
                icon={<CornerUpLeft className="w-4 h-4" />}
              >
                {returnLabel}
                <Kbd className="hidden lg:inline-flex ml-1">R</Kbd>
              </Button>
              <Button
                onClick={onPass}
                disabled={busy}
                aria-keyshortcuts="A"
                className={onReject ? 'order-first col-span-2' : 'order-last'}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={passIcon}
                    variants={iconSwapVariants}
                    initial="initial"
                    animate="enter"
                    exit="exit"
                    className="inline-flex"
                  >
                    {passIcon === 'seal' ? (
                      <SealCheck size={18} tone="ink" filled={false} />
                    ) : passIcon === 'busy' ? (
                      <Spinner />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                  </motion.span>
                </AnimatePresence>
                {sealed ? t('reviewUi.decision.done') : passLabel}
                {!sealed && (
                  <kbd className="hidden lg:inline-flex items-center justify-center ml-1 min-w-[18px] h-[18px] px-1 rounded-[var(--radius-xs)] border border-current font-mono text-micro opacity-60">
                    A
                  </kbd>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </>
  )
})

export default DecisionBar

function Spinner() {
  return <span className="w-4 h-4 rounded-full border-2 border-current border-r-transparent animate-spin" aria-hidden />
}

function NavBtn({
  onClick,
  disabled,
  label,
  kbd,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  label: string
  kbd: string
  children: ReactNode
}) {
  return (
    <Tooltip content={label} shortcut={kbd}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-keyshortcuts={kbd}
        className="w-8 h-8 lg:w-7 lg:h-7 inline-flex items-center justify-center rounded-control border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors duration-micro"
      >
        {children}
      </button>
    </Tooltip>
  )
}
