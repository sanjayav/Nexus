import { forwardRef, type HTMLAttributes, type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'

/**
 * DataTable — styling helpers for real <table> markup (keeps semantics,
 * sorting and keyboard behaviour in the page). Built on `.data-table`
 * (index.css): quiet 32 px sentence-case header, 36 px hairline rows (44 in
 * comfortable density), no zebra, right-aligned tabular numerals (`numeric`),
 * hover + selected rows. The frame is one hairline border and `--shadow-card` (light only).
 *
 *   <TableFrame toolbar={<TableToolbar search={…} filters={…} actions={…} />} footer={…}>
 *     <Table>
 *       <thead><tr><Th>Indicator</Th><Th numeric sort="desc" onSort={…}>Value</Th></tr></thead>
 *       <tbody>{rows.map(r => <Tr key={r.id} selected={r.id === sel}><Td>{r.name}</Td><Td numeric>{r.value}</Td></Tr>)}</tbody>
 *     </Table>
 *   </TableFrame>
 */

export function TableFrame({
  toolbar,
  footer,
  children,
  className = '',
  /** Max height before the body scrolls (sticky header). */
  maxHeight,
}: {
  toolbar?: ReactNode
  footer?: ReactNode
  children: ReactNode
  className?: string
  maxHeight?: number | string
}) {
  return (
    <div className={`table-frame ${className}`}>
      {toolbar && <div className="border-b border-[var(--border-default)] px-3 py-2">{toolbar}</div>}
      <div className="overflow-x-auto" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
        {children}
      </div>
      {footer && (
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-default)] px-4 py-2 text-caption text-[var(--text-tertiary)]">
          {footer}
        </div>
      )}
    </div>
  )
}

/** Toolbar row: search left, filters, actions right. Wraps on narrow screens. */
export function TableToolbar({
  search,
  filters,
  actions,
}: {
  search?: ReactNode
  filters?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {search && <div className="min-w-[200px] flex-1 sm:max-w-[320px]">{search}</div>}
      {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  )
}

/** The <table> itself (`.data-table`). Forwards its ref (scroll-into-view, measuring, keyboard grids). */
export const Table = forwardRef<HTMLTableElement, HTMLAttributes<HTMLTableElement>>(function Table(
  { className = '', children, ...rest },
  ref,
) {
  return (
    <table ref={ref} className={`data-table ${className}`} {...rest}>
      {children}
    </table>
  )
})

export function Th({
  numeric = false,
  sort,
  onSort,
  sticky = false,
  className = '',
  children,
  ...rest
}: ThHTMLAttributes<HTMLTableCellElement> & {
  numeric?: boolean
  /** Current sort on this column, or `none` when sortable but inactive. */
  sort?: 'asc' | 'desc' | 'none'
  onSort?: () => void
  sticky?: boolean
}) {
  const content = onSort ? (
    <button
      type="button"
      onClick={onSort}
      className={`inline-flex items-center gap-1 rounded-[var(--radius-xs)] hover:text-[var(--text-primary)] ${numeric ? 'flex-row-reverse' : ''}`}
    >
      {children}
      {sort === 'asc' ? (
        <ArrowUp className="h-3 w-3" aria-hidden />
      ) : sort === 'desc' ? (
        <ArrowDown className="h-3 w-3" aria-hidden />
      ) : (
        <ChevronsUpDown className="h-3 w-3 opacity-50" aria-hidden />
      )}
    </button>
  ) : (
    children
  )
  return (
    <th
      scope="col"
      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : sort === 'none' ? 'none' : undefined}
      className={`${numeric ? 'num' : ''} ${sticky ? 'sticky top-0 z-[1]' : ''} ${className}`}
      {...rest}
    >
      {content}
    </th>
  )
}

export function Tr({
  selected = false,
  interactive = false,
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLTableRowElement> & { selected?: boolean; interactive?: boolean }) {
  return (
    <tr
      data-selected={selected || undefined}
      className={`${interactive ? 'cursor-pointer' : ''} ${className}`}
      {...rest}
    >
      {children}
    </tr>
  )
}

export function Td({
  numeric = false,
  muted = false,
  className = '',
  children,
  ...rest
}: TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; muted?: boolean }) {
  return (
    <td className={`${numeric ? 'num' : ''} ${muted ? '!text-[var(--text-tertiary)]' : ''} ${className}`} {...rest}>
      {children}
    </td>
  )
}
