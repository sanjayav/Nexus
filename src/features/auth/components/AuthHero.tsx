import { useTranslation } from 'react-i18next'
import { ContourField, NumberTicker } from '../../../ui'
import { FRAMEWORKS } from '../../../lib/frameworks'

/**
 * AuthHero — the ink panel beside the sign-in form (desktop only).
 *
 * The product's contour motif drawing in, plus three catalogue facts that
 * roll in with NumberTicker. Fully static and self-hosted: no third-party
 * runtime, so it renders the same on mainland networks.
 */
const FRAMEWORK_COUNT = FRAMEWORKS.filter((f) => f.status === 'active').length
const ITEM_COUNT = FRAMEWORKS.reduce((n, f) => n + (f.questionCount ?? 0), 0)
const CODES = ['GRI', 'ESRS', 'ISSB', 'TCFD', 'CDP', 'SSE', 'CSDS', 'HKEX ESG', 'CASS-ESG']

export default function AuthHero() {
  const { t } = useTranslation()
  const facts = [
    { value: FRAMEWORK_COUNT, label: t('auth.hero.facts.frameworks') },
    { value: ITEM_COUNT, label: t('auth.hero.facts.items') },
    { value: 2, label: t('auth.hero.facts.languages') },
  ]

  return (
    <aside
      className="relative hidden lg:flex flex-col justify-between overflow-hidden rounded-[20px] isolate lg:sticky lg:top-4 lg:self-start lg:h-[calc(100dvh-2rem)] lg:min-h-[600px]"
      style={{
        background: 'radial-gradient(120% 80% at 100% 0%, rgba(16,185,129,0.16), transparent 55%), var(--bg-inverse)',
        color: 'var(--sidebar-fg)',
        boxShadow: 'var(--shadow-raised), inset 0 0 0 1px var(--sidebar-edge)',
      }}
      aria-label={t('auth.hero.aria')}
    >
      {/* Static artwork */}
      <ContourField
        className="absolute inset-0 w-full h-full -z-10 !text-[color:var(--accent-400)] !opacity-40"
        anchor="top-right"
        rings={22}
        animate
        seed={7}
      />

      {/* Legibility scrim for the copy */}
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[62%] -z-10 pointer-events-none"
        style={{ background: 'linear-gradient(to top, var(--bg-inverse) 18%, transparent)' }}
      />

      <div className="relative p-10 pb-0 pointer-events-none">
        <p className="text-[13px] font-medium" style={{ color: 'var(--sidebar-accent)' }}>
          {t('auth.hero.kicker')}
        </p>
      </div>

      <div className="relative p-10 pointer-events-none">
        <h2
          className="type-display max-w-[440px]"
          style={{ color: 'var(--sidebar-fg)', textWrap: 'balance' }}
        >
          {t('auth.hero.line1')}<br />{t('auth.hero.line2')}
        </h2>
        <p className="mt-4 max-w-[420px] type-body" style={{ color: 'var(--sidebar-fg-muted)' }}>
          {t('auth.hero.body')}
        </p>

        <dl
          className="mt-8 grid grid-cols-3 max-w-[480px]"
          style={{ borderTop: '1px solid var(--sidebar-divider)' }}
        >
          {facts.map((f, i) => (
            <div
              key={f.label}
              className="pt-4 pr-4 flex flex-col-reverse"
              style={{ borderLeft: i === 0 ? 'none' : '1px solid var(--sidebar-divider)', paddingLeft: i === 0 ? 0 : 16 }}
            >
              <dt className="mt-2 type-caption" style={{ color: 'var(--sidebar-fg-muted)' }}>{f.label}</dt>
              <dd className="type-figure text-[28px] leading-none" style={{ color: 'var(--sidebar-fg)' }}>
                <NumberTicker value={f.value} />
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-8 type-caption tracking-[0.02em]" style={{ color: 'var(--sidebar-fg-subtle)' }}>
          {CODES.join('  ·  ')}
        </p>
      </div>
    </aside>
  )
}
