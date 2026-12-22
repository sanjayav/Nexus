import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import BrandLockup, { NexusWordmark } from '../../ui/BrandLockup'
import LangSegment from './LangSegment'
import type { ReportLang } from '../../lib/reportLang'
import CnFilingFooter from '../CnFilingFooter'

/**
 * Chrome for the public, no-login pages (verify, shared report, auditor
 * upload): the Nexus wordmark, a context chip, the language toggle on the
 * plain canvas, and a footer with the maker and partner credits (Aeiforo,
 * SmartESG) on one quiet line. Print hides the chrome.
 */
export default function PublicFrame({
  chip,
  lang,
  onLangChange,
  width = 'md',
  market,
  children,
}: {
  chip?: ReactNode
  lang?: ReportLang
  onLangChange?: (l: ReportLang) => void
  width?: 'sm' | 'md' | 'lg'
  /** The report's organisation market, when the page knows it (hides the ICP footer for global orgs). */
  market?: 'cn' | 'global' | null
  children: ReactNode
}) {
  const { t } = useTranslation()
  const max = width === 'sm' ? 'max-w-[720px]' : width === 'lg' ? 'max-w-[1040px]' : 'max-w-[880px]'
  return (
    <div className="relative min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] print:bg-white overflow-x-clip">
      <header className="relative border-b border-[var(--border-default)] print:hidden">
        <div className={`${max} mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3`}>
          <a href="/" className="inline-flex items-center rounded-[var(--radius-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]" aria-label={t('ui.brand.product')}>
            <NexusWordmark size="sm" />
          </a>
          <div className="flex items-center gap-2 min-w-0">
            {chip && <span className="hidden sm:inline-flex chip whitespace-nowrap">{chip}</span>}
            {lang && onLangChange && (
              <LangSegment value={lang} onChange={onLangChange} label={t('reviewUi.public.languageLabel')} size="sm" showIcon />
            )}
          </div>
        </div>
      </header>

      <main className={`relative ${max} mx-auto px-4 sm:px-6 pt-6 pb-16 sm:pt-10`}>{children}</main>

      <footer className="relative border-t border-[var(--border-default)] print:hidden">
        <div className={`${max} mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between text-caption text-[var(--text-tertiary)]`}>
          <BrandLockup variant="compact" mono />
          <span className="max-w-[40ch] sm:text-right">{t('reviewUi.public.tamperNote')}</span>
        </div>
        <CnFilingFooter market={market} className={`${max} mx-auto px-4 sm:px-6 pb-5 -mt-2`} />
      </footer>
    </div>
  )
}
