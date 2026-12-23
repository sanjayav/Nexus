import type { HTMLAttributes, ReactNode } from 'react'

export interface AiMarkProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /**
   * The provenance label, already translated by the caller (for zh use the
   * statutory wording from `aiLabel`). Rendered above the content; when it is
   * omitted, pass `aria-label` so the block is still announced as AI content.
   */
  label?: ReactNode
  /** Right side of the label row: model, time, a source count, Accept / Dismiss. */
  aside?: ReactNode
  /** `compact` tightens the padding for inline suggestions (a value, one line). */
  density?: 'comfortable' | 'compact'
  /** Render as a `section`, `aside`, `figure`… Default `div`. */
  as?: 'div' | 'section' | 'aside' | 'article' | 'figure'
  children: ReactNode
}

/**
 * AiMark — the one visual treatment for content a model wrote or suggested:
 * a 2 px accent rule on the left, on the accent tint. It marks provenance; it
 * is not decoration. No sparkles, gradients or glows.
 *
 *   <AiMark label={aiLabel.text} aside={<SourceCount n={3} />}>
 *     <p>Scope 1 emissions fell 3.2% against 2025 …</p>
 *   </AiMark>
 *
 * For a marked span inside running text use `<AiMarkInline>`.
 */
export default function AiMark({
  label,
  aside,
  density = 'comfortable',
  as: Tag = 'div',
  className = '',
  children,
  ...rest
}: AiMarkProps) {
  return (
    <Tag className={`ai-mark ${className}`} data-ai-mark data-density={density} {...rest}>
      {(label || aside) && (
        <div className="mb-1.5 flex items-center justify-between gap-3">
          {label ? <span className="ai-mark-label">{label}</span> : <span />}
          {aside && (
            <div className="flex flex-shrink-0 items-center gap-2 text-caption text-[var(--text-tertiary)]">
              {aside}
            </div>
          )}
        </div>
      )}
      {children}
    </Tag>
  )
}

/** A marked span inside running text (an accepted AI rewrite inside a paragraph). */
export function AiMarkInline({ className = '', children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={`ai-mark-inline ${className}`} data-ai-mark="inline" {...rest}>
      {children}
    </span>
  )
}
