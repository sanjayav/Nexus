import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { BrandLockup, NexusWordmark } from '../../../ui'
import LanguageSwitch from '../../../components/LanguageSwitch'
import CnFilingFooter from '../../../components/CnFilingFooter'
import { dur, ease } from '../../../ui/motion'
import AuthHero from './AuthHero'

/**
 * AuthShell — the one frame for every public account page: sign-in, phone
 * sign-in, MFA, SSO, password reset, invitation registration and the
 * self-serve trial sign-up. Form column on the canvas; the ink hero with the
 * full brand lockup on desktop. Phones get the form plus the credits row
 * (no hero, no extra bytes).
 */
export default function AuthShell({ children, hero }: { children: ReactNode; hero?: 'signin' | 'trial' }) {
  const { t } = useTranslation()
  return (
    <div className="grid min-h-[100dvh] w-full grid-cols-[minmax(0,1fr)] gap-4 bg-[var(--bg-app)] text-[var(--text-primary)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.04fr)] lg:p-4">
      <div className="relative flex min-h-[100dvh] flex-col px-5 sm:px-10 lg:min-h-[calc(100dvh-2rem)] lg:px-14">
        <header className="flex h-16 flex-shrink-0 items-center justify-between gap-4 sm:h-20">
          <Link to="/login" aria-label={t('auth.shell.homeAria')} className="rounded-[var(--radius-md)]">
            <NexusWordmark size="sm" />
          </Link>
          <LanguageSwitch size="sm" />
        </header>

        <main className="flex flex-1 items-start justify-center py-6 sm:items-center sm:py-10">
          <motion.div
            className="w-full max-w-[420px]"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.slow, ease: ease.out }}
          >
            {children}
          </motion.div>
        </main>

        <footer className="flex-shrink-0 space-y-4 py-5 text-caption text-[var(--text-tertiary)]">
          <BrandLockup variant="partners" stacked={false} className="lg:hidden" />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>{t('auth.shell.footer', { year: new Date().getFullYear() })}</span>
            <CnFilingFooter />
          </div>
        </footer>
      </div>

      <AuthHero variant={hero ?? 'signin'} />
    </div>
  )
}
