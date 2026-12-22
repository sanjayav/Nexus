import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { IconTile, StatusPill } from '../../../ui'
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
      className="surface-paper divide-y divide-[var(--border-subtle)] overflow-hidden"
    >
      {rows.map(({ key, icon: Icon, configured, provider }) => (
        <motion.li
          key={key}
          {...(staggered ? stagger.item : {})}
          data-service={key}
          className="flex items-center gap-3 px-4 py-3 sm:px-5"
        >
          <IconTile icon={Icon} tone={configured ? 'neutral' : 'muted'} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-small font-medium text-[var(--text-primary)]">
                {t(`systemStatus.services.${key}.name`)}
              </span>
              {provider && (
                <span className="text-caption text-[var(--text-tertiary)]">
                  {t(`systemStatus.providers.${provider}`, { defaultValue: provider })}
                </span>
              )}
            </div>
            <p className="text-caption text-[var(--text-secondary)]">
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
