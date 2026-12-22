import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { BrandLockup, ContourField, NexusWordmark, NumberTicker } from '../../../ui'
import { FRAMEWORKS } from '../../../lib/frameworks'
import { TRIAL_DAYS } from '../../../../shared/subscription'

/**
 * AuthHero — the ink panel beside the auth forms (desktop only): the contour
 * motif drawing in, the product promise, three catalogue facts (sign-in) or
 * what the free trial includes (sign-up), and the full brand lockup at the
 * foot. Fully static and self-hosted, so it renders the same on mainland
 * networks.
 */
const FRAMEWORK_COUNT = FRAMEWORKS.filter((f) => f.status === 'active').length
const ITEM_COUNT = FRAMEWORKS.reduce((n, f) => n + (f.questionCount ?? 0), 0)
const TRIAL_POINTS = ['frameworks', 'team', 'data', 'fullPlatform'] as const

export default function AuthHero({ variant = 'signin' }: { variant?: 'signin' | 'trial' }) {
  const { t } = useTranslation()
  const facts = [
    { value: FRAMEWORK_COUNT, label: t('auth.hero.facts.frameworks') },
    { value: ITEM_COUNT, label: t('auth.hero.facts.items') },
    { value: 2, label: t('auth.hero.facts.languages') },
  ]

  return (
    <aside
      className="surface-ink relative isolate hidden flex-col justify-between overflow-hidden rounded-[20px] lg:sticky lg:top-4 lg:flex lg:h-[calc(100dvh-2rem)] lg:min-h-[640px] lg:self-start"
      style={{
        background:
          'radial-gradient(120% 80% at 100% 0%, color-mix(in srgb, var(--color-signal) 18%, transparent), transparent 55%), var(--bg-inverse)',
        color: 'var(--sidebar-fg)',
        boxShadow: 'var(--shadow-raised), inset 0 0 0 1px var(--sidebar-edge)',
      }}
      aria-label={t('auth.hero.aria')}
    >
      <ContourField
        className="absolute inset-0 -z-10 h-full w-full !text-[color:var(--accent-400)] !opacity-40"
        anchor="top-right"
        rings={22}
        animate
        seed={7}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[70%]"
        style={{ background: 'linear-gradient(to top, var(--bg-inverse) 30%, transparent)' }}
      />

      <div className="relative p-10 pb-0">
        <NexusWordmark size="md" surface="dark" />
      </div>

      <div className="relative p-10">
        <p className="text-small font-medium text-[var(--sidebar-accent)]">
          {variant === 'trial' ? t('auth.hero.trialKicker', { days: TRIAL_DAYS }) : t('auth.hero.kicker')}
        </p>
        <h2 className="type-display mt-3 max-w-[460px] text-[var(--sidebar-fg)]" style={{ textWrap: 'balance' }}>
          {t('auth.hero.line1')}
          <br />
          {t('auth.hero.line2')}
        </h2>
        <p className="type-body mt-4 max-w-[440px] text-[var(--sidebar-fg-muted)]">{t('auth.hero.body')}</p>

        {variant === 'trial' ? (
          <ul className="mt-8 grid max-w-[480px] gap-3 border-t border-[var(--sidebar-divider)] pt-5">
            {TRIAL_POINTS.map((k) => (
              <li key={k} className="flex items-start gap-2.5 text-small text-[var(--sidebar-fg)]">
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--sidebar-accent)]" aria-hidden />
                {t(`auth.hero.trial.${k}`, { days: TRIAL_DAYS })}
              </li>
            ))}
          </ul>
        ) : (
          <dl className="mt-8 grid max-w-[480px] grid-cols-3 border-t border-[var(--sidebar-divider)]">
            {facts.map((f, i) => (
              <div
                key={f.label}
                className={`flex flex-col-reverse pt-4 pr-4 ${i === 0 ? '' : 'border-l border-[var(--sidebar-divider)] pl-4'}`}
              >
                <dt className="mt-2 text-caption text-[var(--sidebar-fg-muted)]">{f.label}</dt>
                <dd className="type-figure text-[28px] leading-none text-[var(--sidebar-fg)]">
                  <NumberTicker value={f.value} />
                </dd>
              </div>
            ))}
          </dl>
        )}

        <BrandLockup
          variant="partners"
          surface="dark"
          size="lg"
          stacked
          className="mt-10 border-t border-[var(--sidebar-divider)] pt-6"
        />
      </div>
    </aside>
  )
}
