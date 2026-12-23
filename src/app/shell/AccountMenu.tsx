import { useTranslation } from 'react-i18next'
import { Check, LogOut } from 'lucide-react'
import { useAuth } from '../../lib/session'
import { setUiLanguage } from '../../features/admin/settings/languagePreference'
import Menu, { type MenuProps } from '../../ui/Menu'
import ThemeToggle from '../../ui/ThemeToggle'

const LOCALES: ReadonlyArray<{ code: string; label: string; lang: string }> = [
  { code: 'en', label: 'English', lang: 'en' },
  { code: 'zh', label: '简体中文', lang: 'zh-CN' },
]

/**
 * AccountMenu — who is signed in, their language, the colour theme and sign
 * out. The one place those live: the top bar's avatar and the sidebar's user
 * row both open it.
 */
export default function AccountMenu({
  trigger,
  side = 'bottom',
  align = 'end',
  className,
}: {
  trigger: MenuProps['trigger']
  side?: MenuProps['side']
  align?: MenuProps['align']
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const { user, logout } = useAuth()
  const current = LOCALES.find((l) => i18n.language.startsWith(l.code)) ?? LOCALES[0]
  const name = user?.name ?? user?.email ?? ''

  return (
    <Menu
      side={side}
      align={align}
      width={240}
      className={className}
      aria-label={t('shell.sidebar.accountMenu')}
      header={
        <div className="min-w-0">
          <p className="text-caption text-[var(--text-tertiary)]">{t('shell.sidebar.signedInAs')}</p>
          <p className="mt-0.5 truncate text-small font-medium text-[var(--text-primary)]">{user?.email ?? name}</p>
        </div>
      }
      items={[
        { id: 'language-heading', heading: t('language.label') },
        ...LOCALES.map((l) => ({
          id: `language-${l.code}`,
          label: <span lang={l.lang}>{l.label}</span>,
          trailing:
            l.code === current.code ? (
              <Check aria-hidden className="h-3.5 w-3.5 text-[var(--color-accent)]" />
            ) : undefined,
          onSelect: () => {
            void setUiLanguage(l.code)
          },
        })),
        { id: 'theme-heading', heading: t('components.theme.label') },
        { id: 'theme', content: <ThemeToggle size="compact" /> },
        { id: 'sep', separator: true as const },
        { id: 'logout', label: t('nav.logout'), icon: <LogOut className="h-4 w-4" />, onSelect: logout },
      ]}
      trigger={trigger}
    />
  )
}
