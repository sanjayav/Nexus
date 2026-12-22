import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { ArrowRight, Landmark, Truck, type LucideIcon } from 'lucide-react'
import { SCOPE3_CALCULATORS } from '../../../calculators/scope3'
import { PCAF_CALCULATORS } from '../../../calculators/pcaf/registry'
import { stagger } from '../../../ui/motion'
import { useAuth } from '../../../lib/session'
import { useFmt } from '../../../lib/fmt'
import { usePcafSummary } from '../queries'

interface Tool {
  to: string
  icon: LucideIcon
  title: string
  body: string
  meta: string
}

/** The two standalone calculators: the page's lead element. */
export default function ToolCards() {
  const { t } = useTranslation()
  const f = useFmt()
  const { permissions } = useAuth()
  const year = new Date().getFullYear()
  // The PCAF card shows the live portfolio total for users who can open it.
  const pcaf = usePcafSummary(year, permissions.includes('calculators.edit'))
  const financed = pcaf.data && pcaf.data.asset_count > 0 ? pcaf.data.total_financed_emissions : null
  const tools: Tool[] = [
    {
      to: '/calculators/scope3',
      icon: Truck,
      title: t('calculators.hub.scope3Title'),
      body: t('calculators.hub.scope3Lead'),
      meta: t('calculators.hub.scope3Meta', { count: SCOPE3_CALCULATORS.length }),
    },
    {
      to: '/calculators/pcaf',
      icon: Landmark,
      title: t('calculators.hub.pcafTitle'),
      body: t('calculators.hub.pcafLead'),
      meta:
        financed != null
          ? t('calculators.hub.pcafMetaFinanced', { total: f.compact(financed), year })
          : t('calculators.hub.pcafMeta', { count: PCAF_CALCULATORS.length }),
    },
  ]
  return (
    <motion.ul
      {...stagger.container()}
      className="grid gap-4 md:grid-cols-2"
      aria-label={t('calculators.hub.moreTitle')}
    >
      {tools.map((tool) => (
        <motion.li key={tool.to} {...stagger.item}>
          <Link
            to={tool.to}
            className="surface-paper surface-interactive group flex h-full flex-col gap-4 p-5 sm:p-6 rounded-[var(--radius-xl)]"
          >
            <span className="flex items-start justify-between gap-3">
              <span
                className="w-10 h-10 rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] text-[var(--text-primary)] grid place-items-center"
                aria-hidden
              >
                <tool.icon className="w-5 h-5" />
              </span>
              <ArrowRight
                className="w-4 h-4 text-[var(--text-tertiary)] transition-transform duration-micro group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]"
                aria-hidden
              />
            </span>
            <span className="min-w-0">
              <span className="block type-h3 text-[var(--text-primary)]">{tool.title}</span>
              <span className="block mt-1 text-small text-[var(--text-secondary)] max-w-[52ch]">{tool.body}</span>
            </span>
            <span className="mt-auto text-caption text-[var(--text-tertiary)] tabular-nums">{tool.meta}</span>
          </Link>
        </motion.li>
      ))}
    </motion.ul>
  )
}
