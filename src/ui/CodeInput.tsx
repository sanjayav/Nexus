import { forwardRef, useState, type ClipboardEvent } from 'react'
import { motion } from 'framer-motion'
import { dur, ease } from './motion'

/**
 * CodeInput — one-time-code entry: six boxes backed by ONE real input, so paste, SMS /
 * e-mail autofill (`autocomplete="one-time-code"`), screen readers and
 * password managers all see a single field. Non-digits are dropped; a pasted
 * "123 456" or "Code: 123456" fills every box. `onComplete` fires once when
 * the last digit lands (auto-submit).
 */
export interface CodeInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  onComplete?: (value: string) => void
  length?: number
  disabled?: boolean
  invalid?: boolean
  label: string
  describedBy?: string
}

const CodeInput = forwardRef<HTMLInputElement, CodeInputProps>(function CodeInput(
  { id, value, onChange, onComplete, length = 6, disabled = false, invalid = false, label, describedBy },
  ref,
) {
  const [focused, setFocused] = useState(false)

  const accept = (raw: string) => {
    const next = raw.replace(/\D/g, '').slice(0, length)
    if (next === value) return
    onChange(next)
    if (next.length === length && value.length !== length) onComplete?.(next)
  }

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    if (!text) return
    e.preventDefault()
    accept(text)
  }

  const active = Math.min(value.length, length - 1)
  return (
    <div className="relative" data-invalid={invalid || undefined}>
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => accept(e.target.value)}
        onPaste={onPaste}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0 disabled:cursor-not-allowed"
        data-testid="code-input"
      />
      <div
        className="grid gap-2 sm:gap-2.5"
        style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
        aria-hidden
      >
        {Array.from({ length }, (_, i) => {
          const char = value[i] ?? ''
          const isActive = focused && i === active && !disabled
          const border = invalid
            ? 'border-[var(--status-danger)]'
            : isActive
              ? 'border-[var(--border-focus)] shadow-[0_0_0_3px_var(--color-brand-soft)]'
              : char
                ? 'border-[var(--border-strong)]'
                : 'border-[var(--border-default)]'
          return (
            <div
              key={i}
              className={`relative flex h-14 items-center justify-center rounded-[var(--radius-lg)] border bg-[var(--bg-primary)] text-[24px] font-semibold tabular-nums text-[var(--text-primary)] transition-[border-color,box-shadow] duration-150 ${border} ${disabled ? 'opacity-60' : ''} ${length % 2 === 0 && i === length / 2 ? 'ml-1 sm:ml-2' : ''}`}
            >
              {char ? (
                <motion.span
                  key={`${char}-${i}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: dur.fast, ease: ease.out }}
                >
                  {char}
                </motion.span>
              ) : isActive ? (
                <motion.span
                  className="h-6 w-px bg-[var(--text-primary)]"
                  animate={{ opacity: [1, 1, 0, 0] }}
                  transition={{ duration: 1.06, repeat: Infinity, times: [0, 0.5, 0.5, 1], ease: 'linear' }}
                />
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
})

export default CodeInput
