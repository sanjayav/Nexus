import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Loader2, Upload } from 'lucide-react'
import Button from './Button'

export interface FileDropZoneProps {
  /** Files dropped or chosen (already filtered to one when `multiple` is off). */
  onFiles: (files: File[]) => void
  /** `accept` for the file picker, e.g. ".csv,text/csv" or "application/pdf". */
  accept?: string
  multiple?: boolean
  disabled?: boolean
  /** Shows a spinner and refuses new files (an upload is in flight). */
  busy?: boolean
  /** Red border/tint (the last file was refused); pair with an error message the caller renders. */
  invalid?: boolean
  /** Main line ("Drop the CSV export here"). */
  title: ReactNode
  /** Quiet second line (formats, size limit). */
  hint?: ReactNode
  /** Replace the upload glyph. */
  icon?: ReactNode
  /**
   * Text of a visible "Choose file" button. Without it the whole zone is the
   * button (click / Enter / Space open the picker).
   */
  actionLabel?: string
  /** Accessible name of the hidden file input / zone. Defaults to `title` when it is text. */
  inputLabel?: string
  /** `stack` — centred column (wizard steps). `row` — compact icon + text line (forms). */
  layout?: 'stack' | 'row'
  /** Row padding: `md` (default) or `sm` for dense forms. */
  size?: 'sm' | 'md'
  'aria-describedby'?: string
  className?: string
  /** data-* hooks forwarded to the zone (tests, form error focus). */
  [data: `data-${string}`]: string | undefined
}

/**
 * FileDropZone — drag-and-drop or pick a file: dashed well that lights up in
 * the brand tint while a file is over it. Validation stays with the caller
 * (type, size) so the message can be specific; pass `invalid` to colour it.
 */
export default function FileDropZone({
  onFiles,
  accept,
  multiple = false,
  disabled = false,
  busy = false,
  invalid = false,
  title,
  hint,
  icon,
  actionLabel,
  inputLabel,
  layout = 'stack',
  size = 'md',
  'aria-describedby': describedBy,
  className = '',
  ...data
}: FileDropZoneProps) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const off = disabled || busy
  const name = inputLabel ?? (typeof title === 'string' ? title : undefined)

  const take = (list: FileList | null) => {
    if (off || !list || list.length === 0) return
    const files = Array.from(list)
    onFiles(multiple ? files : files.slice(0, 1))
  }
  const pick = () => {
    if (!off) input.current?.click()
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    take(e.dataTransfer.files)
  }

  const zoneIsButton = !actionLabel
  const stack = layout === 'stack'
  const tone = over
    ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)]'
    : invalid
      ? 'border-[var(--status-danger-line)] bg-[var(--status-danger-soft)]'
      : `border-[var(--border-strong)] bg-[var(--bg-secondary)] ${zoneIsButton && !off ? 'hover:border-[var(--color-brand)] hover:bg-[var(--color-brand-soft)]' : ''}`

  return (
    <div
      {...data}
      role={zoneIsButton ? 'button' : undefined}
      tabIndex={zoneIsButton && !off ? 0 : undefined}
      aria-label={zoneIsButton ? name : undefined}
      aria-disabled={zoneIsButton && off ? true : undefined}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      data-dragging={over || undefined}
      onClick={
        zoneIsButton
          ? (e) => {
              if (e.target !== input.current) pick()
            }
          : undefined
      }
      onKeyDown={
        zoneIsButton
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                pick()
              }
            }
          : undefined
      }
      onDragOver={(e) => {
        e.preventDefault()
        if (!off) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={[
        'group rounded-[var(--radius-lg)] border border-dashed outline-none transition-colors duration-fast',
        'focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]',
        stack
          ? 'flex flex-col items-center gap-2 px-6 py-8 text-center'
          : `flex items-center gap-3 ${size === 'sm' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`,
        zoneIsButton && !off ? 'cursor-pointer' : '',
        off ? 'opacity-70' : '',
        tone,
        className,
      ].join(' ')}
    >
      <span
        aria-hidden
        className={`flex flex-shrink-0 items-center justify-center text-[var(--text-secondary)] [&>svg]:h-4 [&>svg]:w-4 ${
          stack
            ? 'h-10 w-10 rounded-full border border-[var(--border-default)] bg-[var(--bg-primary)]'
            : 'h-9 w-9 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] group-hover:text-[var(--text-primary)]'
        }`}
      >
        {busy ? <Loader2 className="animate-spin" /> : (icon ?? <Upload />)}
      </span>
      <span className={stack ? '' : 'min-w-0'}>
        <span className="block text-small font-medium text-[var(--text-primary)]">{title}</span>
        {hint && <span className="mt-0.5 block text-caption text-[var(--text-tertiary)]">{hint}</span>}
      </span>
      {actionLabel && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={off}
          onClick={pick}
          className={stack ? 'mt-1' : 'ml-auto'}
        >
          {actionLabel}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={off}
        tabIndex={-1}
        aria-label={name}
        className="sr-only"
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}
