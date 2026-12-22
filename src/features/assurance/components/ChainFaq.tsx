import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { Section } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'

const QUESTIONS = ['howChain', 'howVerify', 'howAnchor'] as const

/** Three plain-language answers for readers new to hash chains. */
export default function ChainFaq() {
  const { t } = useTranslation()
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Section title={t('blockchain.faq.title')}>
      <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {QUESTIONS.map((id) => {
          const expanded = open === id
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => setOpen(expanded ? null : id)}
                aria-expanded={expanded}
                aria-controls={`faq-${id}`}
                className="flex w-full items-center justify-between gap-4 py-4 text-left text-body font-medium text-[var(--text-primary)] transition-colors duration-micro hover:text-[var(--color-brand)]"
              >
                {t(`blockchain.faq.${id}.question`)}
                <ChevronDown
                  className={`h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)] transition-transform duration-fast ease-out ${expanded ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </button>
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div id={`faq-${id}`} {...collapseMotion}>
                    <p className="max-w-[65ch] pb-4 text-body text-[var(--text-secondary)]">
                      {t(`blockchain.faq.${id}.answer`)}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
