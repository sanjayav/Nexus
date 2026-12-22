import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, ChevronDown, Eye, Loader2 } from 'lucide-react'
import type { DemoPersonaDto } from '../../../../shared/contracts/auth'
import { collapseMotion, staggerDelay, dur, ease } from '../../../ui/motion'

/**
 * "Explore the demo workspace" on the sign-in page (GET /api/auth/demo).
 * Opens a picker of the demo's personas (name + role); one click starts a
 * read-only demo session for that persona (POST /api/auth/demo). No password
 * exists anywhere in the bundle.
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
    <section
      aria-labelledby="demo-explore-title"
      data-testid="demo-explore"
      className="surface-muted rounded-[var(--radius-xl)] p-1.5"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="demo-personas"
        onClick={() => setOpen((o) => !o)}
        data-testid="demo-explore-toggle"
        className="group flex min-h-[44px] w-full items-center gap-3 rounded-[var(--radius-lg)] px-2.5 py-2 text-left transition-[background-color] duration-150 hover:bg-[var(--bg-primary)]"
      >
        <span
          aria-hidden
          className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand-soft)] text-[var(--color-brand)]"
        >
          <Eye className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span id="demo-explore-title" className="block text-small font-semibold text-[var(--text-primary)]">
            {open ? t('auth.demo.pickTitle') : t('auth.demo.entry')}
          </span>
          <span className="block text-caption text-[var(--text-secondary)]">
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
            <ul className="grid grid-cols-1 gap-1 px-1 pb-1 pt-1.5 sm:grid-cols-2" data-testid="demo-personas">
              {personas.map((p, i) => {
                const busy = busyId === p.id
                return (
                  <motion.li
                    key={p.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: dur.fast, ease: ease.out, delay: staggerDelay(i) }}
                  >
                    <button
                      type="button"
                      onClick={() => onPick(p)}
                      disabled={disabled}
                      aria-busy={busy}
                      aria-label={t('auth.demo.exploreAs', { name: p.name, role: p.roleLabel })}
                      data-persona-role={p.role ?? ''}
                      className={`group flex min-h-[48px] w-full items-center gap-2.5 rounded-[var(--radius-lg)] border px-2.5 py-2 text-left transition-[background-color,border-color,box-shadow] duration-150 hover:bg-[var(--bg-primary)] hover:shadow-[var(--shadow-card)] disabled:cursor-not-allowed disabled:opacity-60 ${busy ? 'border-[var(--border-focus)] bg-[var(--bg-primary)]' : 'border-transparent'}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-small font-medium text-[var(--text-primary)]">
                          {p.roleLabel}
                        </span>
                        <span className="block truncate text-caption text-[var(--text-tertiary)]">{p.name}</span>
                      </span>
                      {busy ? (
                        <Loader2
                          aria-hidden
                          className="h-3.5 w-3.5 flex-shrink-0 animate-spin text-[var(--color-brand)]"
                        />
                      ) : (
                        <ArrowRight
                          aria-hidden
                          className="h-3.5 w-3.5 flex-shrink-0 -translate-x-1 text-[var(--text-tertiary)] opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100"
                        />
                      )}
                    </button>
                  </motion.li>
                )
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
