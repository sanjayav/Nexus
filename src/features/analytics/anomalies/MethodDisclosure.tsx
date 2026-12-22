import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { collapseMotion } from '../../../ui/motion'
import { RULE_TYPES } from './model'

/** The nine rules, one line each — what an auditor would check by hand. */
export default function MethodDisclosure() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <section className="surface-paper overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="anomaly-rules"
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)]"
      >
        <span>
          <span className="type-h3 block text-[var(--text-primary)]">{t('anomalyPage.method.title')}</span>
          <span className="mt-0.5 block text-caption text-[var(--text-tertiary)]">{t('anomalyPage.method.short')}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-[var(--text-tertiary)] transition-transform duration-fast ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            id="anomaly-rules"
            {...collapseMotion}
            className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]"
          >
            {RULE_TYPES.map((r) => (
              <li key={r} className="px-5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-caption font-semibold text-[var(--text-primary)]">
                    {t(`anomalyPage.rules.${r}.title`)}
                  </span>
                  <span className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
                    {t(`anomalyPage.rules.${r}.severity`)}
                  </span>
                </div>
                <p className="mt-0.5 text-caption text-[var(--text-secondary)]">{t(`anomalyPage.rules.${r}.desc`)}</p>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </section>
  )
}
