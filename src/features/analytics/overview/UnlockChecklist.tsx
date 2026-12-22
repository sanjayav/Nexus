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
    <section className="surface-paper p-5 sm:p-6" aria-labelledby="unlock-h" data-testid="analytics-unlock">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="unlock-h" className="type-h3 text-[var(--text-primary)]">
            {t('analytics.unlock.title')}
          </h2>
          <p className="mt-0.5 text-small text-[var(--text-tertiary)]">{t('analytics.unlock.body')}</p>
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
                  <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[var(--status-success)] text-[var(--bg-primary)]">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <div className="text-small font-medium">{t(`analytics.unlock.items.${it.key}.title`)}</div>
                    <div className="mt-0.5 text-caption">{t('analytics.unlock.unlocked')}</div>
                  </div>
                </div>
              ) : (
                <Link
                  to={it.to}
                  className="group flex h-full items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] p-3.5 transition-colors duration-micro hover:border-[var(--color-brand)] hover:bg-[var(--bg-hover)]"
                >
                  <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[var(--text-tertiary)] group-hover:border-[var(--color-brand)] group-hover:text-[var(--color-brand)]">
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-small font-medium text-[var(--text-primary)]">
                      {t(`analytics.unlock.items.${it.key}.title`)}
                    </div>
                    <div className="mt-0.5 text-caption text-[var(--text-tertiary)]">
                      {t(`analytics.unlock.items.${it.key}.body`)}
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-1 h-4 w-4 text-[var(--text-quaternary)] transition-transform duration-micro group-hover:translate-x-0.5 group-hover:text-[var(--color-brand)]"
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
