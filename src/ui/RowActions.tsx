import type { ReactNode } from 'react'
import { MoreHorizontal, Pencil } from 'lucide-react'
import IconButton from './IconButton'
import Menu, { type MenuEntry } from './Menu'
import Tooltip from './Tooltip'

export interface RowActionsProps {
  /** Accessible name of the overflow (⋯) trigger and its menu, e.g. "More actions for INV-204". */
  menuLabel: string
  /** Overflow menu entries (retire, delete…). Leave empty for no menu. */
  items?: MenuEntry[]
  /** The one frequent action shown as a hover-revealed pencil (edit). */
  edit?: { label: string; onClick: () => void; icon?: ReactNode }
  /** Extra leading actions (already-built IconButtons), e.g. "Chase". */
  children?: ReactNode
  /** Hide the ⋯ trigger until the row is hovered/focused (default false: always visible). */
  revealMenu?: boolean
  className?: string
}

/**
 * Row actions for a table row inside a `group` <tr>: the common action as a
 * hover-revealed icon, everything else in an overflow menu that is portalled
 * so the table frame never clips it. Always visible on touch screens.
 */
export default function RowActions({
  menuLabel,
  items = [],
  edit,
  children,
  revealMenu = false,
  className = '',
}: RowActionsProps) {
  return (
    <div className={`flex items-center justify-end gap-0.5 ${className}`}>
      {children}
      {edit && (
        <Tooltip content={edit.label}>
          <IconButton label={edit.label} icon={edit.icon ?? <Pencil aria-hidden />} reveal onClick={edit.onClick} />
        </Tooltip>
      )}
      {items.length > 0 && (
        <Menu
          portal
          align="end"
          aria-label={menuLabel}
          items={items}
          trigger={(props) => (
            <IconButton {...props} label={menuLabel} icon={<MoreHorizontal aria-hidden />} reveal={revealMenu} />
          )}
        />
      )}
    </div>
  )
}
