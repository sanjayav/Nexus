import { useEffect, useRef } from 'react'
import {
  Search,
  Check,
  ChevronRight,
  Globe,
  Plus,
  ClipboardList,
  Paperclip,
  UserCog,
  FileText,
  Sparkles,
  Menu as MenuIcon,
  X,
} from 'lucide-react'
import { useAuth } from '../../lib/session'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { FrameworkSelector } from '../../components/FrameworkBadge'
import NotificationsBell from './NotificationsBell'
import { useOpenPalette, useMobileNav } from './shellContext'
import ThemeToggle from '../../ui/ThemeToggle'
import Menu from '../../ui/Menu'
import Kbd from '../../ui/Kbd'
import Tooltip from '../../ui/Tooltip'
import { setUiLanguage } from '../../features/admin/settings/languagePreference'
import { routeTitleFor } from './navigation'

/** Shared look for the bar's quiet icon/text buttons. */
const BAR_BTN =
  'pressable inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-md)] text-[var(--text-secondary)] transition-colors duration-[120ms] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] aria-expanded:bg-[var(--bg-hover)] aria-expanded:text-[var(--text-primary)] sm:h-8'

/**
 * TopBar — sticky, translucent strip at the top of the panel.
 * Left: (mobile) nav toggle · section / page breadcrumb.
 * Right: framework · + New · search (⌘K) · language · theme · notifications.
 * Account actions live in the sidebar's user menu.
 */
export default function TopBar() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const location = useLocation()
  const firstName = user?.name?.split(' ')[0] || t('shell.topbar.there')
  const route = routeTitleFor(location.pathname)
  const openPalette = useOpenPalette()
  const mobileNav = useMobileNav()

  return (
    <header className="topbar-surface sticky top-0 z-30 flex h-[var(--topbar-h)] flex-shrink-0 items-center justify-between gap-2 px-3 sm:px-4 lg:px-5">
      {/* Left — nav toggle (mobile) + breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {mobileNav.isMobile && (
          <button
            type="button"
            onClick={() => mobileNav.setOpen(!mobileNav.open)}
            aria-label={mobileNav.open ? t('shell.topbar.closeNav') : t('shell.topbar.openNav')}
            aria-expanded={mobileNav.open}
            aria-controls="mobile-nav-drawer"
            className={`${BAR_BTN} -ml-1 w-10 flex-shrink-0`}
          >
            {mobileNav.open ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        )}
        <nav aria-label={t('components.breadcrumb')} className="flex min-w-0 items-center gap-1.5">
          {route?.section && (
            <>
              <span className="hidden whitespace-nowrap text-small text-[var(--text-tertiary)] sm:inline">
                {t(route.section)}
              </span>
              <ChevronRight
                aria-hidden
                className="hidden h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] sm:inline"
              />
            </>
          )}
          <span className="truncate text-small font-medium text-[var(--text-primary)]" aria-current="page">
            {route?.title
              ? t(route.title)
              : user?.name
                ? t('shell.topbar.greeting', { name: firstName })
                : t('shell.topbar.greetingAnon')}
          </span>
        </nav>
      </div>

      {/* Right */}
      <div className="flex flex-shrink-0 items-center gap-1 sm:gap-1.5">
        <div className="hidden md:block">
          <FrameworkSelector size="sm" />
        </div>

        <NewMenu />

        {/* Search (command palette). Icon-only below md with a 40px target. */}
        <button
          type="button"
          data-tour="topbar-search"
          onClick={openPalette}
          aria-label={t('shell.topbar.openPalette')}
          className="pressable inline-flex h-10 w-10 items-center justify-center gap-2 rounded-[var(--radius-md)] text-[var(--text-tertiary)] transition-colors duration-[120ms] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]
            sm:h-8 md:w-[200px] md:justify-start md:border md:border-[var(--border-default)] md:bg-[var(--bg-secondary)] md:pl-2.5 md:pr-1.5 md:hover:border-[var(--border-strong)] md:hover:bg-[var(--bg-primary)]"
        >
          <Search className="h-4 w-4 flex-shrink-0 md:h-3.5 md:w-3.5" />
          <span className="hidden flex-1 text-left text-small md:inline">{t('nav.search')}</span>
          <Kbd mod className="hidden md:inline-flex">
            K
          </Kbd>
        </button>

        <span aria-hidden className="mx-1 hidden h-5 w-px bg-[var(--border-default)] sm:block" />

        <LanguageSwitcher />

        {/* Theme: light / auto / dark. Below lg it lives in the account menu. */}
        <div className="hidden lg:block">
          <ThemeToggle size="compact" />
        </div>

        <NotificationsBell />
      </div>
    </header>
  )
}

/** Universal "+ New" menu. `n` toggles it (ignored while typing). */
function NewMenu() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (!target) return
      const tag = target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      if (target.closest('[role="dialog"]')) return
      e.preventDefault()
      triggerRef.current?.click()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // "New value" jumps back into the framework the user last edited.
  const lastFramework = (() => {
    try {
      return localStorage.getItem('aeiforo_last_framework') || 'csrd-e1'
    } catch {
      return 'csrd-e1'
    }
  })()

  const icon = (I: typeof Plus) => (
    <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
      <I className="h-3.5 w-3.5" />
    </span>
  )

  return (
    <Menu
      width={264}
      aria-label={t('shell.newMenu.ariaLabel')}
      items={[
        {
          id: 'value',
          icon: icon(ClipboardList),
          label: t('shell.newMenu.value'),
          hint: t('shell.newMenu.valueHint'),
          onSelect: () => navigate(`/disclosure-editor/${lastFramework}?view=spreadsheet`),
        },
        {
          id: 'evidence',
          icon: icon(Paperclip),
          label: t('shell.newMenu.evidence'),
          hint: t('shell.newMenu.evidenceHint'),
          onSelect: () => navigate('/data/evidence?upload=1'),
        },
        {
          id: 'assignment',
          icon: icon(UserCog),
          label: t('shell.newMenu.assignment'),
          hint: t('shell.newMenu.assignmentHint'),
          onSelect: () => navigate('/admin/assignments?action=bulk-assign'),
        },
        {
          id: 'report',
          icon: icon(FileText),
          label: t('shell.newMenu.report'),
          hint: t('shell.newMenu.reportHint'),
          onSelect: () => navigate('/reports?action=new-report'),
        },
        {
          id: 'ai',
          icon: icon(Sparkles),
          label: t('shell.newMenu.aiNarrative'),
          hint: t('shell.newMenu.aiNarrativeHint'),
          onSelect: () => navigate('/reports/ai'),
        },
        { id: 'sep', separator: true },
        {
          id: 'shortcut',
          content: (
            <div className="flex items-center justify-between text-caption text-[var(--text-tertiary)]">
              <span>{t('shell.newMenu.shortcut')}</span>
              <Kbd>N</Kbd>
            </div>
          ),
        },
      ]}
      trigger={(props) => (
        <Tooltip content={t('shell.newMenu.title')} side="bottom">
          <button
            type="button"
            {...props}
            ref={(el) => {
              triggerRef.current = el
              props.ref(el)
            }}
            aria-label={t('shell.newMenu.ariaLabel')}
            className="pressable inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--btn-primary-bg)] text-small font-medium text-[var(--btn-primary-fg)] shadow-[var(--btn-primary-shadow)] transition-colors duration-[120ms] hover:bg-[var(--btn-primary-bg-hover)] sm:h-8 sm:w-auto sm:pl-2 sm:pr-3"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span className="hidden sm:inline">{t('shell.newMenu.new')}</span>
          </button>
        </Tooltip>
      )}
    />
  )
}

const LOCALES: Array<{ code: string; label: string; short: string }> = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'zh', label: '简体中文', short: '中文' },
]

function LanguageSwitcher() {
  const { i18n, t } = useTranslation()
  const current =
    LOCALES.find((l) => l.code === i18n.language) ??
    LOCALES.find((l) => i18n.language?.startsWith(l.code)) ??
    LOCALES[0]

  return (
    <Menu
      width={168}
      aria-label={t('language.label')}
      items={LOCALES.map((l) => ({
        id: l.code,
        label: <span lang={l.code === 'zh' ? 'zh-CN' : 'en'}>{l.label}</span>,
        trailing: l.code === current.code ? <Check className="h-3.5 w-3.5 text-[var(--color-brand)]" /> : undefined,
        onSelect: () => {
          void setUiLanguage(l.code)
        },
      }))}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          title={t('language.label')}
          aria-label={`${t('language.label')}: ${current.label}`}
          className={`${BAR_BTN} w-10 sm:w-auto sm:px-2`}
        >
          <Globe className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden text-caption font-medium md:inline">{current.short}</span>
        </button>
      )}
    />
  )
}
