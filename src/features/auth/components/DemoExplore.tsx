import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, ChevronDown, Loader2 } from 'lucide-react'
import type { DemoPersonaDto } from '../../../../shared/contracts/auth'
import { collapseMotion } from '../../../ui/motion'

/**
 * "Explore the demo workspace" on the sign-in page (GET /api/auth/demo).
 * Opens a list of the demo's personas (role + name); one click starts a
 * read-only demo session for that persona (POST /api/auth/demo). No password
 * exists anywhere in the bundle. Rendered as a row of the "other ways in"
 * group on the sign-in page (NewHere), which supplies the border.
 */
export default function DemoExplore({
  personas,
  busyId,
  disabled,
  onPick,
}: {
  personas: DemoPersonaDto[]
  /** The persona whose session is being opened. */
  busyId: string | null
  disabled: boolean
  onPick: (persona: DemoPersonaDto) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="demo-explore-title" data-testid="demo-explore">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="demo-personas"
        onClick={() => setOpen((o) => !o)}
        data-testid="demo-explore-toggle"
        className="flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-micro ease-out hover:bg-[var(--bg-hover)] focus-visible:-outline-offset-2"
      >
        <span className="min-w-0 flex-1">
          <span id="demo-explore-title" className="block text-small font-medium text-[var(--text-primary)]">
            {open ? t('auth.demo.pickTitle') : t('auth.demo.entry')}
          </span>
          <span className="mt-0.5 block text-caption text-[var(--text-secondary)]">
            {open ? t('auth.demo.pickHint') : t('auth.demo.entryBody')}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="personas" id="demo-personas" {...collapseMotion}>
            <ul className="border-t border-[var(--border-default)]" data-testid="demo-personas">
              {personas.map((p) => {
                const busy = busyId === p.id
                return (
                  <li key={p.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => onPick(p)}
                      disabled={disabled}
                      aria-busy={busy}
                      aria-label={t('auth.demo.exploreAs', { name: p.name, role: p.roleLabel })}
                      data-persona-role={p.role ?? ''}
                      className={`group flex h-10 w-full items-center gap-3 px-3.5 text-left focus-visible:-outline-offset-2 transition-colors duration-micro ease-out hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-60 ${busy ? 'bg-[var(--bg-hover)]' : ''}`}
                    >
                      <span className="min-w-0 flex-1 truncate text-small font-medium text-[var(--text-primary)]">
                        {p.roleLabel}
                      </span>
                      <span className="max-w-[45%] flex-shrink-0 truncate text-caption text-[var(--text-tertiary)]">
                        {p.name}
                      </span>
                      {busy ? (
                        <Loader2
                          aria-hidden
                          className="h-3.5 w-3.5 flex-shrink-0 animate-spin text-[var(--text-secondary)]"
                        />
                      ) : (
                        <ArrowRight
                          aria-hidden
                          className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] transition-colors duration-micro ease-out group-hover:text-[var(--text-primary)]"
                        />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
