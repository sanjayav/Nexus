import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { revealOnRowHover } from './tableMotion'

type Size = 'xs' | 'sm' | 'md' | 'lg'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  /** Accessible name — required, the button has no visible text. */
  label: string
  /** A 16 px lucide icon (sized by the button). */
  icon: ReactNode
  /** xs 24 · sm 28 · md 32 (default) · lg 36 px square. */
  size?: Size
  /** `danger` turns the glyph red on hover (remove / delete). */
  tone?: 'default' | 'danger'
  /**
   * Row actions: `true` hides the button until the row (a `group` parent) is
   * hovered or focused; `'dim'` keeps it at 60 % until then. Always visible on touch.
   */
  reveal?: boolean | 'dim'
}

const SIZE: Record<Size, string> = {
  xs: 'h-6 w-6 rounded-[var(--radius-sm)] [&_svg]:h-3.5 [&_svg]:w-3.5',
  sm: 'h-7 w-7 rounded-[var(--radius-sm)] [&_svg]:h-3.5 [&_svg]:w-3.5',
  md: 'h-8 w-8 rounded-[var(--radius-md)] [&_svg]:h-4 [&_svg]:w-4',
  lg: 'h-9 w-9 rounded-[var(--radius-md)] [&_svg]:h-4 [&_svg]:w-4',
}

const DIM =
  'opacity-60 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'

/**
 * IconButton — an icon-only action (open row, copy, clear, overflow trigger).
 * Quiet tertiary glyph, hover well, focus ring; `aria-expanded` keeps it lit
 * while its menu is open. Pair with Tooltip when the icon is not self-evident.
 */
const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, size = 'md', tone = 'default', reveal = false, className = '', type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={[
        'pressable inline-flex flex-shrink-0 items-center justify-center text-[var(--text-tertiary)]',
        'transition-[opacity,background-color,color] duration-micro',
        'hover:bg-[var(--bg-hover)] aria-expanded:bg-[var(--bg-active)] aria-expanded:text-[var(--text-primary)] aria-expanded:opacity-100',
        tone === 'danger' ? 'hover:text-[var(--status-danger)]' : 'hover:text-[var(--text-primary)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]',
        'disabled:pointer-events-none disabled:opacity-40',
        SIZE[size],
        reveal === 'dim' ? DIM : reveal ? revealOnRowHover : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {icon}
    </button>
  )
})

export default IconButton
