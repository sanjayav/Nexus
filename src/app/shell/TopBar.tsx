import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Search,
  ChevronRight,
  Plus,
  ClipboardList,
  Paperclip,
  UserCog,
  FileText,
  PenLine,
  Menu as MenuIcon,
  PanelRight,
  X,
} from 'lucide-react'
import { useAuth } from '../../lib/session'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { hasPermission } from '../../lib/rbac'
import { SPINE_ROUTES, type SpineStageKey } from '../../lib/journey'
import { firstOpen, useCanOpen } from '../../lib/routeAccess'
import { useAssistant } from '../../lib/assistantSlot'
import JourneyBar from '../../components/JourneyBar'
import NotificationsBell from './NotificationsBell'
import AccountMenu from './AccountMenu'
import { useCurrentHub, useOpenPalette, useMobileNav } from './shellContext'
import { routeTitleFor } from './navigation'
import { useCycleSpine } from '../hubs/useCycleSpine'
import Avatar from '../../ui/Avatar'
import Menu, { type MenuEntry } from '../../ui/Menu'
import Kbd from '../../ui/Kbd'
import Tooltip from '../../ui/Tooltip'

/** Shared look for the bar's quiet icon buttons. */
const BAR_BTN =
  'pressable inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] transition-colors duration-[120ms] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] aria-expanded:bg-[var(--bg-hover)] aria-expanded:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-hover)] aria-pressed:text-[var(--text-primary)] sm:h-8 sm:w-8'

/**
 * TopBar — the strip at the top of the work panel.
 *
 *   left    (mobile) navigation toggle · destination / page breadcrumb · the cycle spine
 *   right   "Search or ask" (⌘K) · New · AI assistant toggle · messages · account
 *
 * Language and theme live in the account menu. The spine is the one cycle
 * indicator in the product (Plan → Collect → Review → Write → Sign → Publish).
 */
export default function TopBar() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const location = useLocation()
  const hub = useCurrentHub()
  const openPalette = useOpenPalette()
  const mobileNav = useMobileNav()
  const assistant = useAssistant()

  // The session's own hub names the page; a URL outside its navigation still gets its catalogue name.
  const crumb = hub
    ? { section: hub.destination.label, title: (hub.link ?? hub.tab).label }
    : routeTitleFor(location.pathname)
  const firstName = user?.name.split(' ')[0]

  return (
    <header className="topbar-surface sticky top-0 z-30 flex h-[var(--topbar-h)] flex-shrink-0 items-center justify-between gap-3 px-3 sm:px-4 lg:px-5">
      {/* Left — nav toggle (mobile), breadcrumb, cycle spine */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {mobileNav.isMobile && (
          <button
            type="button"
            onClick={() => mobileNav.setOpen(!mobileNav.open)}
            aria-label={mobileNav.open ? t('shell.topbar.closeNav') : t('shell.topbar.openNav')}
            aria-expanded={mobileNav.open}
            aria-controls="mobile-nav-drawer"
            className={`${BAR_BTN} -ml-1`}
          >
            {mobileNav.open ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        )}
        <nav aria-label={t('components.breadcrumb')} className="flex min-w-0 flex-shrink items-center gap-1.5">
          {crumb && (
            <>
              <span className="hidden whitespace-nowrap text-small text-[var(--text-tertiary)] sm:inline">
                {t(crumb.section)}
              </span>
              <ChevronRight
                aria-hidden
                className="hidden h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] sm:inline"
              />
            </>
          )}
          <span className="truncate text-small font-medium text-[var(--text-primary)]" aria-current="page">
            {crumb
              ? t(crumb.title)
              : firstName
                ? t('shell.topbar.greeting', { name: firstName })
                : t('shell.topbar.greetingAnon')}
          </span>
        </nav>
        {/* The guided preview plays its own sample cycle; the workspace's real one would read as part of it. */}
        {!location.pathname.startsWith('/future') && (
          <>
            <span aria-hidden className="mx-2 hidden h-4 w-px flex-shrink-0 bg-[var(--border-default)] md:block" />
            <CycleSpine condensed={assistant.open} />
          </>
        )}
      </div>

      {/* Right */}
      <div className="flex flex-shrink-0 items-center gap-1 sm:gap-1.5">
        {/* Search or ask (command palette). Icon-only below md with a 40px target. */}
        <button
          type="button"
          data-tour="topbar-search"
          onClick={openPalette}
          aria-label={t('shell.topbar.search')}
          aria-keyshortcuts="Meta+K Control+K"
          className="pressable inline-flex h-10 w-10 items-center justify-center gap-2 rounded-[var(--radius-md)] text-[var(--text-tertiary)] transition-colors duration-[120ms] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]
            sm:h-8 md:w-[220px] md:justify-start md:border md:border-[var(--border-default)] md:bg-[var(--bg-secondary)] md:pl-2.5 md:pr-1.5 md:hover:border-[var(--border-strong)] md:hover:bg-[var(--bg-primary)]"
        >
          <Search className="h-4 w-4 flex-shrink-0 md:h-3.5 md:w-3.5" />
          <span className="hidden flex-1 truncate text-left text-small md:inline">{t('shell.topbar.search')}</span>
          <Kbd mod className="hidden md:inline-flex">
            K
          </Kbd>
        </button>

        <NewMenu />

        {assistant.available && (
          <Tooltip content={t('shell.topbar.assistant')} side="bottom">
            <button
              type="button"
              onClick={assistant.toggle}
              aria-label={t('shell.topbar.assistant')}
              aria-pressed={assistant.open}
              data-assistant-toggle
              className={BAR_BTN}
            >
              <PanelRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </Tooltip>
        )}

        <NotificationsBell />

        <AccountMenu
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label={t('shell.sidebar.accountMenu')}
              data-account-menu
              className={`${BAR_BTN} rounded-full`}
            >
              <Avatar name={user?.name ?? user?.email ?? ''} size="sm" />
            </button>
          )}
        />
      </div>
    </header>
  )
}

/** Width from which the six stages fit beside the breadcrumb and the right-hand cluster. */
const SPINE_WIDE_FROM = 1440

function useViewportAtLeast(px: number): boolean {
  const read = () => typeof window === 'undefined' || window.innerWidth >= px
  const [wide, setWide] = useState(read)
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= px)
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [px])
  return wide
}

/**
 * The spine in the bar: all six stages where there is room (a wide viewport
 * with the assistant column closed), otherwise the current stage as one
 * button that opens the six. Hidden below md, where the bar has no room.
 */
function CycleSpine({ condensed }: { condensed: boolean }) {
  const spine = useCycleSpine()
  const can = useCanOpen()
  const wide = useViewportAtLeast(SPINE_WIDE_FROM)
  const hrefFor = useCallback((stage: SpineStageKey) => firstOpen(can, ...SPINE_ROUTES[stage]), [can])
  return (
    <div className="hidden min-w-0 md:block">
      <JourneyBar spine={spine} hrefFor={hrefFor} compact={condensed || !wide} />
    </div>
  )
}

/** The one "New" action. Lists only what this session may create; `n` opens it (ignored while typing). */
function NewMenu() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { permissions } = useAuth()
  const can = useCanOpen()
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

  const has = (p: string) => hasPermission(permissions, p)
  const actions: Array<{ id: string; icon: typeof Plus; label: string; hint: string; to: string; allowed: boolean }> = [
    {
      id: 'value',
      icon: ClipboardList,
      label: t('shell.newMenu.value'),
      hint: t('shell.newMenu.valueHint'),
      to: `/disclosure-editor/${lastFramework}?view=spreadsheet`,
      allowed: has('data.enter'),
    },
    {
      id: 'evidence',
      icon: Paperclip,
      label: t('shell.newMenu.evidence'),
      hint: t('shell.newMenu.evidenceHint'),
      to: '/data/evidence?upload=1',
      allowed: has('data.upload'),
    },
    {
      id: 'assignment',
      icon: UserCog,
      label: t('shell.newMenu.assignment'),
      hint: t('shell.newMenu.assignmentHint'),
      to: '/admin/assignments?action=bulk-assign',
      allowed: true,
    },
    {
      id: 'report',
      icon: FileText,
      label: t('shell.newMenu.report'),
      hint: t('shell.newMenu.reportHint'),
      to: '/reports?action=new-report',
      allowed: has('reports.create'),
    },
    {
      id: 'ai',
      icon: PenLine,
      label: t('shell.newMenu.aiNarrative'),
      hint: t('shell.newMenu.aiNarrativeHint'),
      to: '/reports/ai',
      // api/ai/draft.ts: reports.create or reports.author (the route guard adds reports.view).
      allowed: has('reports.create') || has('reports.author'),
    },
  ]
  const open = actions.filter((a) => a.allowed && can(a.to))
  if (open.length === 0) return null

  const items: MenuEntry[] = [
    ...open.map((a) => ({
      id: a.id,
      icon: <a.icon />,
      label: a.label,
      hint: a.hint,
      onSelect: () => navigate(a.to),
    })),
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
  ]

  return (
    <Menu
      width={264}
      aria-label={t('shell.newMenu.ariaLabel')}
      items={items}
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
            className="pressable inline-flex h-10 w-10 flex-shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--btn-primary-bg)] text-small font-medium text-[var(--btn-primary-fg)] transition-colors duration-[120ms] hover:bg-[var(--btn-primary-bg-hover)] sm:h-8 sm:w-auto sm:pl-2 sm:pr-3"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            <span className="hidden sm:inline">{t('shell.newMenu.new')}</span>
          </button>
        </Tooltip>
      )}
    />
  )
}
