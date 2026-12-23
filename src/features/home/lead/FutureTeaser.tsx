import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Wand2 } from 'lucide-react'
import { useCanOpen } from '../../../lib/routeAccess'

const FUTURE_PATH = '/future'

/**
 * The way into Future Reporting (beta, features/future) from the home page:
 * one quiet, accent-edged row. The module itself loads only when the link is
 * followed; this row shares nothing with it but the route and its strings.
 */
export default function FutureTeaser({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const can = useCanOpen()
  if (!can(FUTURE_PATH)) return null
  return (
    <Link
      to={FUTURE_PATH}
      state={{ hub: 'future' }}
      data-home-future
      className={`group flex items-center gap-3 rounded-float border border-[var(--color-accent-line)] bg-[var(--color-accent-tint)] px-4 py-3 shadow-[var(--shadow-card)] transition-[border-color,transform] duration-micro ease-out hover:border-[var(--color-accent)] active:scale-[0.99] motion-reduce:active:scale-100 ${className}`}
    >
      <Wand2 aria-hidden className="h-4 w-4 flex-shrink-0 text-[var(--color-accent)]" strokeWidth={1.5} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-small font-medium text-[var(--text-primary)]">
          {t('future.name')}
          <span className="inline-flex h-[18px] items-center rounded-full border border-[var(--color-accent-line)] bg-[var(--bg-primary)] px-1.5 text-[11px] font-medium leading-none text-[var(--color-accent)]">
            {t('future.beta')}
          </span>
        </span>
        <span className="mt-0.5 block text-small text-[var(--text-secondary)]">{t('future.teaser.body')}</span>
      </span>
      <span className="hidden flex-shrink-0 items-center gap-1 text-small font-medium text-[var(--text-primary)] sm:inline-flex">
        {t('future.teaser.cta')}
        <ArrowRight
          aria-hidden
          className="h-3.5 w-3.5 transition-transform duration-fast ease-out group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  )
}
