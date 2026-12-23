import type { CSSProperties } from 'react'

/**
 * Animated marks — small SVG icons that move once, for a reason:
 *
 *   AnimatedCheck   a tick that draws itself (a step completes, a save lands)
 *   AnimatedArrow   the arrow in a call-to-action; it extends on hover
 *   LoadingMark     three dots on the logo's diagonal, for "working on it"
 *
 * All three inherit `currentColor`, take a pixel `size`, are `aria-hidden`
 * unless given a `title`, and stand still under `prefers-reduced-motion`
 * (the CSS lives in `src/index.css`, "Animated marks"). They draw at the
 * system stroke weight (1.5 at 16 px).
 */

interface MarkProps {
  /** Width and height in px. Default 16. */
  size?: number
  className?: string
  /** Accessible name; omit when the mark is decorative. */
  title?: string
  style?: CSSProperties
}

const a11y = (title?: string) =>
  title ? ({ role: 'img', 'aria-label': title } as const) : ({ 'aria-hidden': true } as const)

export interface AnimatedCheckProps extends MarkProps {
  /** Draw the tick on mount (default) or render it already drawn. */
  play?: boolean
  /** Put the tick in a filled accent disc that pops in first. */
  filled?: boolean
  /** Delay before the draw starts, in ms (to sequence a list of steps). */
  delay?: number
  strokeWidth?: number
}

/**
 * A tick that draws itself in 320 ms. `filled` sets it white on an accent
 * disc (a finished step); without it the tick takes `currentColor`.
 * Re-mount it (change `key`) to play again.
 */
export function AnimatedCheck({
  size = 16,
  className = '',
  title,
  style,
  play = true,
  filled = false,
  delay = 0,
  strokeWidth = 1.75,
}: AnimatedCheckProps) {
  const timing = { '--nx-draw-delay': `${delay + (filled ? 120 : 0)}ms` } as CSSProperties
  return (
    <svg
      className={`flex-shrink-0 ${className}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      focusable="false"
      style={style}
      {...a11y(title)}
    >
      {filled && (
        <circle
          className="nx-pop"
          data-play={play ? '' : undefined}
          cx={8}
          cy={8}
          r={8}
          fill="var(--color-accent-solid)"
          style={
            { transformBox: 'fill-box', transformOrigin: 'center', '--nx-draw-delay': `${delay}ms` } as CSSProperties
          }
        />
      )}
      <path
        className="nx-draw"
        data-play={play ? '' : undefined}
        d={filled ? 'M4.75 8.3l2.2 2.2 4.3-4.8' : 'M3.5 8.5l3 3 6-6.75'}
        pathLength={1}
        stroke={filled ? 'var(--color-on-accent)' : 'currentColor'}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={timing}
      />
    </svg>
  )
}

export interface AnimatedArrowProps extends MarkProps {
  /** Which way the action leads. Default `right`. */
  direction?: 'right' | 'up-right'
}

/**
 * The arrow at the end of a call-to-action. At rest it is a chevron; when its
 * button or link (the nearest `button`, `a` or `.group`) is hovered or
 * focused, the head moves 3 px and a shaft grows out behind it.
 *
 *   <Button icon={<AnimatedArrow />} iconPosition="right">Continue</Button>
 */
export function AnimatedArrow({ size = 16, className = '', title, style, direction = 'right' }: AnimatedArrowProps) {
  return (
    <svg
      className={`nx-arrow flex-shrink-0 ${className}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      style={{ ...(direction === 'up-right' ? { rotate: '-45deg' } : null), ...style }}
      {...a11y(title)}
    >
      <path className="nx-arrow-shaft" d="M3 8h9" />
      <path className="nx-arrow-head" d="M8.5 4.5L12 8l-3.5 3.5" />
    </svg>
  )
}

/**
 * Three accent dots on a rising diagonal (the link of the Nexus mark),
 * pulsing in turn. Use where the product is working on something that takes
 * longer than a button spinner: a report being generated, a file being read.
 */
export function LoadingMark({ size = 16, className = '', title, style }: MarkProps) {
  return (
    <svg
      className={`flex-shrink-0 ${className}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      focusable="false"
      style={style}
      {...(title ? { role: 'status', 'aria-label': title } : { 'aria-hidden': true })}
    >
      {[
        [3, 12],
        [8, 8],
        [13, 4],
      ].map(([cx, cy]) => (
        <circle
          key={cx}
          className="nx-loading-dot"
          cx={cx}
          cy={cy}
          r={1.75}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        />
      ))}
    </svg>
  )
}
