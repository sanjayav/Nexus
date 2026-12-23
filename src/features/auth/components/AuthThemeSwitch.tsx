import { AnimatePresence, motion } from 'framer-motion'
import { Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useColorMode } from '../../../ui/theme'

/**
 * One quiet button in the auth header that flips between the dark and light
 * theme. The glyph shows the theme in use; the name says what a press does.
 * The choice is stored by ThemeProvider, so the app opens in it after sign-in.
 */
export default function AuthThemeSwitch() {
  const { t } = useTranslation()
  const { resolvedColorMode, setColorMode } = useColorMode()
  const dark = resolvedColorMode === 'dark'
  const next = dark ? 'light' : 'dark'
  const Icon = dark ? Moon : Sun
  return (
    <button
      type="button"
      onClick={() => setColorMode(next)}
      aria-label={t('components.theme.switchTo', { label: t(`components.theme.${next}`) })}
      data-testid="auth-theme"
      className="relative inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] transition-colors duration-micro ease-out hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={resolvedColorMode}
          className="inline-flex"
          initial={{ opacity: 0, rotate: -45, scale: 0.8 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 45, scale: 0.8 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
        </motion.span>
      </AnimatePresence>
    </button>
  )
}
