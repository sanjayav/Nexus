import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * A row that scrolls sideways (tabs on a phone) must show that it does. This
 * pair makes the overflow evident without a scrollbar or a fade:
 *
 *   const row = useOverflowEdges<HTMLDivElement>()
 *   <div className="relative">
 *     <div ref={row.ref} className="flex overflow-x-auto">…</div>
 *     {row.start && <OverflowChevron side="start" onClick={() => row.nudge(-1)} />}
 *     {row.end && <OverflowChevron side="end" onClick={() => row.nudge(1)} />}
 *   </div>
 *
 * The chevrons are a pointer / touch affordance only (hidden from assistive
 * tech and the tab order): the row's own items stay reachable by keyboard and
 * the browser scrolls the focused one into view.
 */
/** The chevron at a scrolling row's clipped edge. `surface` is the background the row sits on. */
export function OverflowChevron({
  side,
  onClick,
  surface = 'var(--bg-panel)',
  className = '',
}: {
  side: 'start' | 'end'
  onClick: () => void
  surface?: string
  className?: string
}) {
  const Icon = side === 'start' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      aria-hidden
      tabIndex={-1}
      data-overflow-hint={side}
      onClick={onClick}
      style={{ background: surface }}
      className={`absolute inset-y-0 z-[1] flex w-7 items-center justify-center text-[var(--text-secondary)] transition-colors duration-micro ease-out hover:text-[var(--text-primary)] ${
        side === 'start'
          ? 'left-0 border-r border-[var(--border-default)]'
          : 'right-0 border-l border-[var(--border-default)]'
      } ${className}`}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  )
}
