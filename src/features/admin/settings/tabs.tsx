import { useEffect, useRef, type KeyboardEvent } from 'react'
import { LayoutGroup, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { spring } from '../../../ui/motion'
import { GROUPS, SETTINGS_TABS, TAB_ICON, type SettingsTab } from './tabModel'

const NEXT_KEYS: Partial<Record<string, 1 | -1>> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

/**
 * Settings navigation: a grouped list on wide screens (Workspace · Personal),
 * a scrolling row on narrow ones. One sliding active pill. Arrow keys / Home /
 * End move focus and selection (WAI-ARIA tabs pattern).
 */
export function SettingsNav({
  value,
  onChange,
  badges = {},
}: {
  value: SettingsTab
  onChange: (tab: SettingsTab) => void
  /** Small dot on a tab that needs attention (e.g. 2FA off). */
  badges?: Partial<Record<SettingsTab, 'warning' | 'danger'>>
}) {
  const { t } = useTranslation()
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Narrow screens: keep the active tab visible in the scrolling row (never scrolls the page).
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>(`[data-tab="${value}"]`)
    if (list && el && list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, el.offsetLeft - 16)
  }, [value])

  const onKeyDown = (e: KeyboardEvent) => {
    const i = SETTINGS_TABS.indexOf(value)
    const step = NEXT_KEYS[e.key]
    const next: SettingsTab | undefined =
      step !== undefined
        ? SETTINGS_TABS[(i + step + SETTINGS_TABS.length) % SETTINGS_TABS.length]
        : e.key === 'Home'
          ? SETTINGS_TABS[0]
          : e.key === 'End'
            ? SETTINGS_TABS[SETTINGS_TABS.length - 1]
            : undefined
    if (!next) return
    e.preventDefault()
    onChange(next)
    listRef.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
  }

  return (
    <LayoutGroup id="settings-nav">
      <div
        ref={listRef}
        role="tablist"
        aria-label={t('settings.tabs.aria')}
        aria-orientation="vertical"
        onKeyDown={onKeyDown}
        className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:sticky lg:top-6 lg:mx-0 lg:flex-col lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden"
      >
        {GROUPS.map((group) => (
          <div key={group.id} role="presentation" className="flex flex-shrink-0 gap-1 lg:flex-col lg:gap-0.5">
            <div role="presentation" className="hidden px-2.5 pb-1.5 lg:block">
              <div className="text-caption font-medium text-[var(--text-secondary)]">
                {t(`settings.groups.${group.id}.label`)}
              </div>
              <div className="text-caption text-[var(--text-tertiary)]">{t(`settings.groups.${group.id}.hint`)}</div>
            </div>
            {group.tabs.map((tab) => {
              const on = tab === value
              const Icon = TAB_ICON[tab]
              const badge = badges[tab]
              return (
                <button
                  key={tab}
                  id={`settings-tab-${tab}`}
                  data-tab={tab}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`settings-panel-${tab}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => onChange(tab)}
                  className={`relative flex h-9 flex-shrink-0 items-center gap-2.5 whitespace-nowrap rounded-[var(--radius-md)] px-2.5 text-small font-medium transition-colors duration-micro ease-out
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]
                    ${on ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}
                >
                  {on && (
                    <motion.span
                      layoutId="settings-nav-active"
                      transition={spring.snappy}
                      aria-hidden
                      className="absolute inset-0 rounded-[var(--radius-md)] bg-[var(--bg-active)]"
                    />
                  )}
                  <Icon
                    className={`relative h-4 w-4 ${on ? 'text-[var(--color-brand)]' : 'text-[var(--text-tertiary)]'}`}
                    aria-hidden
                  />
                  <span className="relative">{t(`settings.tabs.${tab}`)}</span>
                  {badge && (
                    <span
                      role="img"
                      className={`relative ml-auto h-1.5 w-1.5 rounded-full ${badge === 'danger' ? 'bg-[var(--status-danger)]' : 'bg-[var(--status-warning)]'}`}
                      aria-label={t('settings.tabs.attention')}
                    />
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </LayoutGroup>
  )
}
