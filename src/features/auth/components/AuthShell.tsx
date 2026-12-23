import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BrandLockup } from '../../../ui'
import { NexusLogo } from '../../../ui/NexusLogo'
import LanguageSwitch from '../../../components/LanguageSwitch'
import CnFilingFooter from '../../../components/CnFilingFooter'
import AuthThemeSwitch from './AuthThemeSwitch'
import BrandPanel from './BrandPanel'
import '../auth.css'

/**
 * AuthShell — the one frame for every public account page: sign-in, phone
 * sign-in, two-step verification, SSO, password reset, invitation
 * registration and the self-serve trial sign-up.
 *
 * From 1280 px up it is two panels: the form on the left (logo, language and
 * theme above it; the co-brand credit and legal line below) and the animated
 * brand panel on the right. Below that the brand panel gives way to a quiet
 * dot-grid wash behind the header, and the page is one centred column. The
 * logo draws itself once on arrival. Nothing here is an image, and the
 * animated diagram is a separate chunk, so the form is usable at once on slow
 * and mainland networks.
 */
export default function AuthShell({
  children,
  width = 'form',
  tagline = true,
}: {
  children: ReactNode
  width?: 'form' | 'wide'
  /** The product line in the footer; the sign-in page carries it under its title instead. */
  tagline?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="auth-root grid min-h-[100dvh] w-full bg-[var(--bg-app)] text-[var(--text-primary)] xl:grid-cols-[minmax(520px,5fr)_7fr]">
      <div className="relative flex min-h-[100dvh] min-w-0 flex-col">
        <div className="auth-wash pointer-events-none absolute inset-x-0 top-0 h-56 xl:hidden" aria-hidden />

        <header className="relative flex h-16 flex-shrink-0 items-center justify-between gap-4 px-5 sm:px-8 xl:px-10">
          <Link
            to="/login"
            aria-label={t('auth.shell.homeAria')}
            className="inline-flex rounded-control text-[var(--text-primary)]"
            data-testid="auth-mark"
          >
            <NexusLogo size={24} animated />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitch size="sm" />
            <AuthThemeSwitch />
          </div>
        </header>

        <main className="relative flex flex-1 items-start justify-center px-5 pb-12 pt-6 sm:pt-[8vh] xl:pb-8 xl:pt-[7vh]">
          <div className={`w-full ${width === 'wide' ? 'max-w-[440px]' : 'max-w-[368px]'}`}>{children}</div>
        </main>

        <footer className="relative flex flex-shrink-0 flex-col items-center gap-2 px-5 pb-6 text-center text-caption text-[var(--text-tertiary)] xl:flex-row xl:flex-wrap xl:justify-between xl:px-10 xl:text-left">
          <div className="flex flex-col items-center gap-2 xl:items-start xl:gap-1">
            <p className="xl:hidden">
              {tagline && (
                <>
                  <span className="text-[var(--text-secondary)]">{t('auth.shell.tagline')}</span>
                  <span aria-hidden className="mx-1.5">
                    ·
                  </span>
                </>
              )}
              <span>{t('auth.shell.pillars')}</span>
            </p>
            <BrandLockup variant="compact" className="justify-center xl:justify-start" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <span>{t('auth.shell.footer', { year: new Date().getFullYear() })}</span>
            <CnFilingFooter />
          </div>
        </footer>
      </div>

      <BrandPanel />
    </div>
  )
}
