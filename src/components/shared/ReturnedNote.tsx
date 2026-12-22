import { CornerDownLeft, MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export interface ReturnedNoteProps {
  /** The reviewer's note; empty or missing reads as "sent back without a note". */
  note?: string | null
  /** Who sent it back, when known. */
  by?: string | null
  /**
   * `card` — captioned callout with the quoted note (the task lead, a report section);
   * `inline` — one quiet line under a list row;
   * `strip` — tinted line with the reviewer's name (home lists).
   */
  variant?: 'card' | 'inline' | 'strip'
  className?: string
}

/**
 * The reviewer's note on work that was sent back, shown where the work is —
 * a task, a home list row, a report chapter — so nobody has to open a
 * thread to learn what to fix. A return without a note says so instead of
 * showing nothing.
 */
export default function ReturnedNote({ note, by, variant = 'card', className = '' }: ReturnedNoteProps) {
  const { t } = useTranslation()
  const text = note?.trim()
  const attributed = text && by ? t('components.returned.noteBy', { name: by, note: text }) : null

  if (variant === 'strip') {
    return (
      <p
        className={`flex gap-2 rounded-[var(--radius-md)] bg-[var(--status-danger-soft)] px-3 py-2 text-small text-[var(--text-primary)] ${className}`}
      >
        <CornerDownLeft className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--status-danger)]" aria-hidden />
        <span className="sr-only">{t('components.returned.note')}</span>
        <span className="break-words">{attributed ?? text ?? t('components.returned.noNote')}</span>
      </p>
    )
  }

  if (variant === 'inline') {
    return (
      <span className={`flex min-w-0 items-start gap-1.5 text-small text-[var(--text-secondary)] ${className}`}>
        <MessageSquare className="mt-[3px] h-3.5 w-3.5 flex-shrink-0 text-[var(--status-danger)]" aria-hidden />
        <span className="sr-only">{t('components.returned.note')}</span>
        <span className="line-clamp-2 text-pretty">
          {attributed ?? (text ? t('components.returned.quoted', { note: text }) : t('components.returned.noNote'))}
        </span>
      </span>
    )
  }

  return (
    <figure
      className={`min-w-0 rounded-[var(--radius-md)] border border-[var(--status-danger-line)] bg-[var(--status-danger-soft)] px-3.5 py-2.5 ${className}`}
    >
      <figcaption className="flex items-center gap-1.5 text-caption font-medium text-[var(--status-danger)]">
        <MessageSquare className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
        {!text
          ? t('components.returned.noNote')
          : by
            ? t('components.returned.noteFrom', { name: by })
            : t('components.returned.note')}
      </figcaption>
      {text && (
        <blockquote className="mt-1 line-clamp-3 type-small text-pretty text-[var(--text-primary)]">
          {t('components.returned.quoted', { note: text })}
        </blockquote>
      )}
    </figure>
  )
}
