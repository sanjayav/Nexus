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
            className="surface-paper surface-interactive group flex h-full items-start gap-3 p-4 sm:p-5"
          >
            <tool.icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="type-h3 text-[var(--text-primary)]">{tool.title}</span>
                <span className="flex-shrink-0 text-caption tabular-nums text-[var(--text-tertiary)]">{tool.meta}</span>
              </span>
              <span className="mt-1 block max-w-[60ch] text-small text-[var(--text-secondary)]">{tool.body}</span>
            </span>
            <ArrowRight
              className="mt-1 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)] transition-transform duration-micro group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]"
              aria-hidden
            />
          </Link>
        </motion.li>
      ))}
    </motion.ul>
  )
}
