import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { StatusPill } from '../../../ui'
import { stagger } from '../../../ui/motion'
import type { ServiceRow } from './model'

/**
 * Services as a dense, scannable list for power users: what each one does in
 * plain words, which provider runs it, and whether it is set up here.
 */
export default function ServiceList({
  rows,
  testId,
  staggered = false,
}: {
  rows: ServiceRow[]
  testId?: string
  staggered?: boolean
}) {
  const { t } = useTranslation()
  return (
    <motion.ul
      {...(staggered ? stagger.container() : {})}
      data-testid={testId}
      className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]"
    >
      {rows.map(({ key, icon: Icon, configured, provider }) => (
        <motion.li
          key={key}
          {...(staggered ? stagger.item : {})}
          data-service={key}
          className="flex min-h-11 items-center gap-3 py-2.5"
        >
          <Icon className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-small">
            <span className="font-medium text-[var(--text-primary)]">
              {t(`systemStatus.services.${key}.name`)}
              {provider && (
                <span className="ml-2 text-caption font-normal text-[var(--text-tertiary)]">
                  {t(`systemStatus.providers.${provider}`, { defaultValue: provider })}
                </span>
              )}
            </span>
            <p className="min-w-0 text-[var(--text-tertiary)]">
              {configured
                ? t(`systemStatus.services.${key}.purpose`)
                : t('systemStatus.integration.notSetUpHint', { purpose: t(`systemStatus.services.${key}.purpose`) })}
            </p>
          </div>
          {configured ? (
            <StatusPill tone="success" dot>
              {t('systemStatus.integration.configured')}
            </StatusPill>
          ) : (
            <StatusPill tone="neutral">{t('systemStatus.integration.notConfigured')}</StatusPill>
          )}
        </motion.li>
      ))}
    </motion.ul>
  )
}
