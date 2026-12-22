import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { BrandLockup, NexusMark } from '../../../ui'
import LanguageSwitch from '../../../components/LanguageSwitch'
import CnFilingFooter from '../../../components/CnFilingFooter'
import { dur, ease } from '../../../ui/motion'

/**
 * AuthShell — the one frame for every public account page: sign-in, phone
 * sign-in, two-step verification, SSO, password reset, invitation
 * registration and the self-serve trial sign-up. One centred column on the
 * canvas: the mark, the page's form, then the product line, the co-brand
 * credit and the legal line. No hero panel, no imagery, nothing to download
 * beyond the form (renders the same on mainland networks).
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
    <div className="flex min-h-[100dvh] w-full flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
      <header className="flex h-14 flex-shrink-0 items-center justify-end px-5 sm:px-8">
        <LanguageSwitch size="sm" />
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-12 pt-4 sm:pt-[7vh]">
        <motion.div
          className={`w-full ${width === 'wide' ? 'max-w-[400px]' : 'max-w-[360px]'}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: dur.slow, ease: ease.out }}
        >
          <Link
            to="/login"
            aria-label={t('auth.shell.homeAria')}
            className="mb-6 inline-flex rounded-control"
            data-testid="auth-mark"
          >
            <NexusMark size={32} />
          </Link>
          {children}
        </motion.div>
      </main>

      <footer className="flex flex-shrink-0 flex-col items-center gap-2 px-5 pb-6 text-center text-caption text-[var(--text-tertiary)]">
        <p>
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
        <BrandLockup variant="compact" mono className="justify-center" />
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span>{t('auth.shell.footer', { year: new Date().getFullYear() })}</span>
          <CnFilingFooter />
        </div>
      </footer>
    </div>
  )
}
