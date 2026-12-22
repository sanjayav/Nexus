import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { Menu, StatusPill } from '../../../ui'
import type { AssignmentStatus, QuestionAssignment } from '../api'
import { statusMoves } from './model'

/**
 * A row's status pill. When the caller can move the row (start, submit,
 * withdraw, review, approve) the pill opens a menu of those moves; otherwise
 * it is a plain pill.
 */
export default function StatusMenu({
  assignment,
  name,
  onMove,
  openUp = false,
}: {
  assignment: QuestionAssignment
  /** Code and wording, for the accessible name. */
  name: string
  onMove: (a: QuestionAssignment, to: AssignmentStatus) => void
  /** Open above the pill (rows near the bottom of the scroll area). */
  openUp?: boolean
}) {
  const { t } = useTranslation()
  const moves = statusMoves(assignment)

  if (moves.length === 0) return <StatusPill status={assignment.status} size="sm" />

  return (
    <Menu
      align="start"
      side={openUp ? 'top' : 'bottom'}
      width={220}
      aria-label={t('dataEntry.sheet.moveMenu', { code: name })}
      items={moves.map((m) => ({
        id: m.to,
        label: t(m.action),
        trailing: <StatusPill status={m.to} size="sm" />,
        onSelect: () => {
          onMove(assignment, m.to)
        },
      }))}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="group/pill -mx-1 inline-flex cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-[var(--radius-md)] px-1 py-0.5 transition-colors duration-micro hover:bg-[var(--bg-hover)]"
          aria-label={t('dataEntry.sheet.moveMenu', { code: name })}
        >
          <StatusPill status={assignment.status} size="sm" />
          <ChevronDown
            className="h-3.5 w-3.5 text-[var(--text-tertiary)] transition-colors group-hover/pill:text-[var(--text-primary)]"
            aria-hidden
          />
        </button>
      )}
    />
  )
}
