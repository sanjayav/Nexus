import Avatar, { initialsOf } from './Avatar'
import Tooltip from './Tooltip'

export interface StackPerson {
  /** Stable key (user id, realtime connection id). */
  id: string | number
  name: string
  /** Tooltip + accessible name; defaults to `name`. */
  label?: string
  /** Solid identity colour (realtime presence) — overrides the name tint so it matches the cursor/ring. */
  color?: string
  src?: string | null
}

export interface AvatarStackProps {
  people: StackPerson[]
  /** Faces shown before the "+n" chip (default 4). */
  max?: number
  size?: 'xs' | 'sm' | 'md'
  /** Accessible text for the "+n" chip, e.g. n => `${n} more in this room`. */
  moreLabel: (n: number) => string
  /** Group name for screen readers ("3 others are editing"). */
  'aria-label'?: string
  className?: string
}

const DIM = { xs: 'h-5 w-5 text-[10px]', sm: 'h-6 w-6 text-[11px]', md: 'h-7 w-7 text-caption' } as const
// A ring in the surface colour separates overlapping faces on any background.
const RING = 'ring-2 ring-[var(--bg-primary)]'

/**
 * AvatarStack — overlapping faces for "who is here" (realtime presence,
 * reviewers, assignees), each with a tooltip, then a "+n" chip. Renders
 * nothing when the list is empty.
 */
export default function AvatarStack({
  people,
  max = 4,
  size = 'sm',
  moreLabel,
  'aria-label': ariaLabel,
  className = '',
}: AvatarStackProps) {
  if (people.length === 0) return null
  const visible = people.slice(0, max)
  const overflow = people.length - visible.length
  return (
    <div role="group" aria-label={ariaLabel} className={`flex items-center -space-x-1.5 ${className}`}>
      {visible.map((p) => {
        const label = p.label ?? p.name
        return (
          <Tooltip key={p.id} content={label}>
            <span role="img" aria-label={label} className={`inline-flex rounded-full ${RING}`}>
              {p.color ? (
                <span
                  className={`${DIM[size]} inline-flex items-center justify-center rounded-full font-semibold text-white`}
                  style={{ background: p.color }}
                  aria-hidden
                >
                  {initialsOf(p.name).slice(0, 1)}
                </span>
              ) : (
                <Avatar
                  name={p.name}
                  src={p.src}
                  size={size === 'md' ? 'md' : size}
                  className={size === 'md' ? '!h-7 !w-7' : ''}
                />
              )}
            </span>
          </Tooltip>
        )
      })}
      {overflow > 0 && (
        <Tooltip content={moreLabel(overflow)}>
          <span
            role="img"
            aria-label={moreLabel(overflow)}
            className={`${DIM[size]} ${RING} inline-flex items-center justify-center rounded-full bg-[var(--bg-tertiary)] font-semibold tabular-nums text-[var(--text-secondary)]`}
          >
            +{overflow}
          </span>
        </Tooltip>
      )}
    </div>
  )
}
