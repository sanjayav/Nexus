import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { CalendarCheck, FolderSync, LifeBuoy, Users } from 'lucide-react'
import { stagger } from '../../../ui/motion'

const ITEMS = [
  { id: 'noEnd', Icon: CalendarCheck },
  { id: 'team', Icon: Users },
  { id: 'carryOver', Icon: FolderSync },
  { id: 'setup', Icon: LifeBuoy },
] as const

/** What the full platform adds, in plain words. No prices, tiers or seat pricing. */
export default function Capabilities() {
  const { t } = useTranslation()
  return (
    <motion.ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2" {...stagger.container()} data-testid="capabilities">
      {ITEMS.map(({ id, Icon }) => (
        <motion.li key={id} className="flex gap-3" {...stagger.item}>
          <Icon className="mt-1 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          <div className="min-w-0">
            <p className="type-h3 text-[var(--text-primary)]">{t(`subscription.capabilities.${id}.title`)}</p>
            <p className="mt-0.5 text-small text-[var(--text-secondary)]">
              {t(`subscription.capabilities.${id}.body`)}
            </p>
          </div>
        </motion.li>
      ))}
    </motion.ul>
  )
}
