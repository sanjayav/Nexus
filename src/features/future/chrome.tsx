import { useTranslation } from 'react-i18next'
import { FlaskConical } from 'lucide-react'

/** The "Beta" tag beside the module's name. */
export function BetaPill({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      data-beta
      className={`inline-flex h-[18px] items-center rounded-full border border-[var(--color-accent-line)] bg-[var(--color-accent-tint)] px-1.5 text-[11px] font-medium leading-none text-[var(--color-accent)] ${className}`}
    >
      {t('future.beta')}
    </span>
  )
}

/**
 * The standing notice that this is an illustrative preview on sample data.
 * Short on the run (it stays on screen throughout), long on the setup.
 */
export function BetaNote({ long = false, className = '' }: { long?: boolean; className?: string }) {
  const { t } = useTranslation()
  return (
    <p
      data-testid="future-note"
      className={`flex items-start gap-2 text-caption text-[var(--text-tertiary)] ${className}`}
    >
      <FlaskConical aria-hidden className="mt-px h-3.5 w-3.5 flex-shrink-0" strokeWidth={1.5} />
      <span>
        {t('future.note')}
        {long && <span className="mt-1 block">{t('future.noteLong')}</span>}
      </span>
    </p>
  )
}
