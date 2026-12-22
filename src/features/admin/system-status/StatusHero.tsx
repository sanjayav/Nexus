import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Gauge } from 'lucide-react'
import { textSwapVariants } from '../../../ui/motion'
import type { Overall } from './model'

const LOOK: Record<Overall, { box: string; icon: string; Icon: typeof CheckCircle2 }> = {
  ok: {
    box: 'bg-[var(--status-success-soft)] border-[var(--status-success-line)]',
    icon: 'text-[var(--status-success)]',
    Icon: CheckCircle2,
  },
  slow: {
    box: 'bg-[var(--status-warning-soft)] border-[var(--status-warning-line)]',
    icon: 'text-[var(--status-warning)]',
    Icon: Gauge,
  },
  down: {
    box: 'bg-[var(--status-danger-soft)] border-[var(--status-danger-line)]',
    icon: 'text-[var(--status-danger)]',
    Icon: AlertTriangle,
  },
}

/**
 * The one sentence an executive needs: is the platform working? Plain
 * language, a calm tint for the state, and how many services are ready.
 */
export default function StatusHero({ state, ready, total }: { state: Overall; ready: number; total: number }) {
  const { t } = useTranslation()
  const look = LOOK[state]
  const Icon = look.Icon
  return (
    <section
      role="status"
      aria-live="polite"
      data-testid="system-overall"
      data-state={state}
      className={`flex flex-col gap-4 rounded-[var(--radius-2xl)] border px-5 py-5 sm:flex-row sm:items-center sm:px-6 ${look.box}`}
    >
      <span
        className="relative flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[var(--bg-primary)]"
        aria-hidden
      >
        {state === 'ok' && (
          <span className="absolute inset-0 rounded-full bg-[var(--status-success)] opacity-20 motion-safe:animate-ping" />
        )}
        <Icon className={`relative h-6 w-6 ${look.icon}`} />
      </span>
      <div className="min-w-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.h2
            key={state}
            variants={textSwapVariants}
            initial="initial"
            animate="enter"
            exit="exit"
            className="type-h2 text-[var(--text-primary)]"
          >
            {t(`systemStatus.overall.${state}.title`)}
          </motion.h2>
        </AnimatePresence>
        <p className="mt-0.5 max-w-[65ch] text-small text-[var(--text-secondary)]">
          {t(`systemStatus.overall.${state}.body`)}
        </p>
      </div>
      <div className="flex-shrink-0 text-left sm:text-right">
        <div className="type-figure text-[var(--text-primary)] tabular-nums">
          {ready}
          <span className="text-[var(--text-tertiary)]"> / {total}</span>
        </div>
        <div className="text-caption text-[var(--text-secondary)]">{t('systemStatus.overall.servicesReady')}</div>
      </div>
    </section>
  )
}
