import { Loader2, Trash2 } from 'lucide-react'
import { revealOnRowHover } from '../../ui/tableMotion'

export interface RevokeButtonProps {
  /** Visible text, e.g. "Revoke". */
  label: string
  /** Names the row, e.g. "Revoke key ci-deploy". */
  ariaLabel: string
  busy: boolean
  onClick: () => void
}

/**
 * Destructive row action for tables (revoke a key, a token, a session): sits
 * in a `group` row, appears on row hover/focus (always on touch), and spins
 * while working.
 */
export default function RevokeButton({ label, ariaLabel, busy, onClick }: RevokeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={ariaLabel}
      aria-busy={busy || undefined}
      className={`${busy ? 'opacity-100' : revealOnRowHover} inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)] px-2.5 text-small font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-danger)] disabled:cursor-wait sm:h-8`}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      )}
      {label}
    </button>
  )
}
