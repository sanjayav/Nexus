import { useTranslation } from 'react-i18next'
import { ArrowRight, Loader2 } from 'lucide-react'
import { DEMO_ACCOUNTS } from '../demoAccounts'

/** One tile per demo role (see ../demoAccounts.ts). Rendered only when the build has VITE_DEMO_PASSWORD. */

export default function DemoRoleTiles({
  activeEmail,
  disabled,
  onPick,
}: {
  activeEmail: string | null
  disabled: boolean
  onPick: (email: string) => void
}) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="demo-roles-title" className="surface-muted rounded-[var(--radius-xl)] p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="demo-roles-title" className="type-h3 text-[var(--text-primary)]">
          {t('auth.demo.title')}
        </h2>
        <span className="text-caption text-[var(--text-tertiary)]">{t('auth.demo.note')}</span>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((acc) => {
          const busy = activeEmail === acc.email
          const label = t(`auth.roleTiles.${acc.role}.label`)
          return (
            <button
              key={acc.email}
              type="button"
              onClick={() => onPick(acc.email)}
              disabled={disabled}
              aria-label={t('auth.login.quickAria', { role: label })}
              aria-busy={busy}
              title={t(`auth.roleTiles.${acc.role}.desc`)}
              className={`group relative flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-lg)] border px-2.5 py-2 text-left transition-[background-color,border-color,box-shadow] duration-150 hover:bg-[var(--bg-primary)] hover:shadow-[var(--shadow-card)] disabled:cursor-not-allowed disabled:opacity-60 ${busy ? 'border-[var(--border-focus)] bg-[var(--bg-primary)]' : 'border-transparent'}`}
            >
              <span
                aria-hidden
                className="inline-flex h-7 w-9 flex-shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-brand-soft)] text-caption font-semibold tabular-nums text-[var(--color-brand)]"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : acc.role}
              </span>
              <span className="min-w-0 text-small font-medium leading-snug text-[var(--text-primary)]">{label}</span>
              <ArrowRight
                aria-hidden
                className="ml-auto h-3.5 w-3.5 flex-shrink-0 -translate-x-1 text-[var(--text-tertiary)] opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100"
              />
            </button>
          )
        })}
      </div>
    </section>
  )
}
