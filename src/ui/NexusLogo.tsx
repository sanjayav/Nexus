import type { CSSProperties } from 'react'

/**
 * The Nexus mark and wordmark.
 *
 * The mark is an N read as a junction: two stems in the text colour
 * (`currentColor`) joined by one diagonal in the accent green, with a node
 * where the diagonal meets each stem. Three strokes and two dots on a 24 px
 * grid, so it holds at 16 px (favicon, collapsed sidebar) and scales to a
 * login hero without redrawing.
 *
 * `animated` plays a one-time draw-in (stems, then the diagonal, then the
 * nodes) in about 700 ms. The keyframes live in `src/index.css`
 * (`.nexus-mark[data-animated]`) and are switched off under
 * `prefers-reduced-motion`, where the finished mark is shown at once.
 */

export interface NexusMarkProps {
  /** Rendered width and height in px. Default 24. */
  size?: number
  className?: string
  /** Play the one-time draw-in on mount. */
  animated?: boolean
  /** Accessible name. Omit when the mark sits next to the word "Nexus" (it is then decorative). */
  title?: string
  style?: CSSProperties
}

/** The symbol alone. */
export function NexusMark({ size = 24, className = '', animated = false, title, style }: NexusMarkProps) {
  return (
    <svg
      className={`nexus-mark flex-shrink-0 ${className}`}
      data-animated={animated ? '' : undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={style}
    >
      {/* Stems. pathLength=1 lets one dash value draw any stroke. */}
      <path className="nexus-mark-stem" d="M6 19V5" pathLength={1} stroke="currentColor" strokeWidth={2.5} />
      <path
        className="nexus-mark-stem nexus-mark-stem-2"
        d="M18 5v14"
        pathLength={1}
        stroke="currentColor"
        strokeWidth={2.5}
      />
      {/* The connection. */}
      <path
        className="nexus-mark-link"
        d="M6 5l12 14"
        pathLength={1}
        stroke="var(--color-accent-mark, var(--color-accent))"
        strokeWidth={2.5}
      />
      {/* Nodes at the two junctions. */}
      <circle className="nexus-mark-node" cx={6} cy={5} r={2.75} fill="var(--color-accent-mark, var(--color-accent))" />
      <circle
        className="nexus-mark-node nexus-mark-node-2"
        cx={18}
        cy={19}
        r={2.75}
        fill="var(--color-accent-mark, var(--color-accent))"
      />
    </svg>
  )
}

export interface NexusLogoProps {
  /** Height of the mark in px; the wordmark scales with it. Default 24. */
  size?: number
  className?: string
  /** Play the one-time draw-in on mount (mark draws, wordmark fades up). */
  animated?: boolean
}

/** Mark + "Nexus" wordmark. The product name is not translated. */
export function NexusLogo({ size = 24, className = '', animated = false }: NexusLogoProps) {
  return (
    <span
      className={`nexus-logo inline-flex select-none items-center ${className}`}
      data-animated={animated ? '' : undefined}
      style={{ gap: Math.round(size * 0.36) }}
    >
      <NexusMark size={size} animated={animated} />
      <span
        className="nexus-logo-word font-semibold leading-none"
        style={{ fontSize: Math.round(size * 0.78), letterSpacing: '-0.025em', fontFamily: 'var(--font-latin)' }}
      >
        Nexus
      </span>
    </span>
  )
}

export default NexusLogo
