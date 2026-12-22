import { Sun, Monitor, Moon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useColorMode, type ColorMode } from './theme'

interface ThemeToggleProps {
  /** Compact = 28 × 24 px buttons (menus). Default = 32 × 28 px (Settings). */
  size?: 'compact' | 'default'
  className?: string
}

const OPTIONS: { value: ColorMode; icon: typeof Sun; label: string }[] = [
  { value: 'light', icon: Sun, label: 'Light' },
  { value: 'auto', icon: Monitor, label: 'Auto' },
  { value: 'dark', icon: Moon, label: 'Dark' },
]

/**
 * Three-state color-mode toggle (Light / Auto / Dark).
 * Restrained, segmented control with a quiet selected pill. Built to look
 * deliberate in both light and dark surrounding chrome — it picks colors
 * from the theme token system rather than hardcoding white-on-black.
 */
export default function ThemeToggle({ size = 'default', className }: ThemeToggleProps) {
  const { t } = useTranslation()
  const { colorMode, setColorMode } = useColorMode()
  const dim = size === 'compact' ? 'w-7 h-6' : 'w-8 h-7'
  const icon = size === 'compact' ? 'w-3.5 h-3.5' : 'w-4 h-4'

  return (
    <div
      role="group"
      aria-label={t('components.theme.label')}
      className={[
        'inline-flex items-center gap-0.5 p-0.5 rounded-control',
        'bg-[var(--bg-tertiary)]',
        className ?? '',
      ].join(' ')}
    >
      {OPTIONS.map(({ value, icon: Icon, label: fallback }) => {
        const active = colorMode === value
        const label = t(`components.theme.${value}`, { defaultValue: fallback })
        return (
          <button
            key={value}
            type="button"
            onClick={() => setColorMode(value)}
            aria-pressed={active}
            aria-label={t('components.theme.switchTo', { label })}
            title={label}
            className={[
              dim,
              'flex items-center justify-center rounded-[var(--radius-xs)] border',
              'transition-colors duration-micro ease-out',
              active
                ? 'border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            <Icon className={icon} strokeWidth={1.8} />
          </button>
        )
      })}
    </div>
  )
}
