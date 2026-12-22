import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Check, type LucideIcon } from 'lucide-react'
import { stagger } from '../../../ui/motion'

export interface UnlockItem {
  key: 'target' | 'emissions' | 'variance' | 'materiality'
  done: boolean
  to: string
  icon: LucideIcon
}

/** Panels without data collapse into one checklist instead of empty cards. */
export default function UnlockChecklist({ items }: { items: UnlockItem[] }) {
  const { t } = useTranslation()
  const done = items.filter((i) => i.done).length
  return (
    <section aria-labelledby="unlock-h" data-testid="analytics-unlock">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="unlock-h" className="type-h2 text-[var(--text-primary)]">
            {t('analytics.unlock.title')}
          </h2>
          <p className="mt-1 text-small text-[var(--text-secondary)]">{t('analytics.unlock.body')}</p>
        </div>
        <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('analytics.unlock.progress', { done, total: items.length })}
        </span>
      </div>
      <motion.ul {...stagger.container()} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((it) => {
          const Icon = it.icon
          return (
            <motion.li key={it.key} {...stagger.item}>
              {it.done ? (
                <div className="flex h-full items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-3.5 text-[var(--text-tertiary)]">
                  <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--status-success)]" aria-hidden />
                  <div className="min-w-0">
                    <div className="text-small font-medium">{t(`analytics.unlock.items.${it.key}.title`)}</div>
                    <div className="mt-0.5 text-caption">{t('analytics.unlock.unlocked')}</div>
                  </div>
                </div>
              ) : (
                <Link
                  to={it.to}
                  className="group flex h-full items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] p-3.5 transition-colors duration-micro hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                >
                  <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="text-small font-medium text-[var(--text-primary)]">
                      {t(`analytics.unlock.items.${it.key}.title`)}
                    </div>
                    <div className="mt-0.5 text-caption text-[var(--text-tertiary)]">
                      {t(`analytics.unlock.items.${it.key}.body`)}
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-1 h-4 w-4 text-[var(--text-quaternary)] transition-transform duration-micro group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]"
                    aria-hidden
                  />
                </Link>
              )}
            </motion.li>
          )
        })}
      </motion.ul>
    </section>
  )
}
