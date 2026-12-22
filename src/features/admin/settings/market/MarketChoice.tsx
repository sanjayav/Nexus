import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Check, Globe2, MapPin } from 'lucide-react'
import type { OrgMarket } from '../../../../lib/api/orgSettings'
import { spring } from '../../../../ui/motion'
import type { DraftSectionProps } from './draft'

const MARKETS: OrgMarket[] = ['global', 'cn']
const EFFECTS = ['language', 'ai', 'timezone', 'calendar'] as const

/** The two-card market picker plus what the choice changes. */
export function MarketChoice({ draft, set, disabled, uid }: DraftSectionProps) {
  const { t } = useTranslation()
  return (
    <>
      <div role="radiogroup" aria-label={t('market.market.title')} className="grid gap-3 sm:grid-cols-2">
        {MARKETS.map((m) => {
          const on = draft.market === m
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={on}
              data-market={m}
              disabled={disabled}
              onClick={() => set('market', m)}
              className={`relative rounded-[var(--radius-lg)] border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] disabled:cursor-not-allowed ${
                on ? 'border-transparent' : 'border-[var(--border-default)] hover:border-[var(--border-strong)]'
              } bg-[var(--bg-primary)]`}
            >
              {on && (
                <motion.span
                  layoutId={`market-ring-${uid}`}
                  transition={spring.snappy}
                  aria-hidden
                  className="absolute inset-0 rounded-[var(--radius-lg)] ring-2 ring-[var(--text-primary)]"
                />
              )}
              <span className="relative flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[var(--radius-md)] ${
                    on
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {m === 'cn' ? <MapPin className="h-4 w-4" aria-hidden /> : <Globe2 className="h-4 w-4" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-body font-medium text-[var(--text-primary)]">
                      {t(`market.market.${m}.label`)}
                    </span>
                    {on && <Check className="h-4 w-4 text-[var(--color-brand)]" aria-hidden />}
                  </span>
                  <span className="mt-1 block text-small text-[var(--text-secondary)]">
                    {t(`market.market.${m}.body`)}
                  </span>
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-2 text-small text-[var(--text-secondary)] sm:grid-cols-2">
        {EFFECTS.map((k) => (
          <li key={k} className="flex items-start gap-2">
            <Check className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--color-brand)]" aria-hidden />
            <span>{t(`market.market.effects.${draft.market}.${k}`)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
