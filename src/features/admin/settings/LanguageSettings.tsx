import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, Mail } from 'lucide-react'
import { toAppLocale } from '../../../lib/api/users'
import { Button, notify, Skeleton, StateBoundary, StatusPill } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import { SettingsSection } from '../../../components/settings/primitives'
import { useClearUserLocale, useUserLocale } from '../queries'
import { setUiLanguage, UI_LANGUAGES } from './languagePreference'
import { isPublicDemoSession } from '../../../lib/session'
import DisplaySection from './DisplaySection'

/** Interface language (saved on the server so emails follow it) and display options. */
export default function LanguageSettings() {
  const { t, i18n } = useTranslation()
  const pref = useUserLocale()
  const clear = useClearUserLocale()
  const [busy, setBusy] = useState<string | null>(null)
  const current = toAppLocale(i18n.language)

  const choose = async (code: string) => {
    if (code === current && pref.data?.locale === code) return
    setBusy(code)
    const saved = await setUiLanguage(code)
    setBusy(null)
    // The public demo never saves a preference (languagePreference.ts): nothing failed.
    if (!saved && !isPublicDemoSession())
      notify.error(t('settings.language.saveFailed'), { description: t('settings.language.saveFailedHint') })
  }

  const useDefault = () =>
    clear.mutate(undefined, {
      onSuccess: () => notify.success(t('settings.language.clearedToast')),
      onError: (e) => notify.error(t('settings.language.saveFailed'), { description: errorMessage(e) }),
    })

  const langName = (code: string | null | undefined) => UI_LANGUAGES.find((l) => l.code === code)?.label ?? '—'
  const outOfSync = !!pref.data && pref.data.locale !== null && pref.data.locale !== current

  return (
    <div>
      <SettingsSection title={t('settings.language.title')} description={t('settings.language.description')}>
        <div
          role="radiogroup"
          aria-label={t('settings.language.title')}
          className="surface-paper divide-y divide-[var(--border-subtle)] overflow-hidden"
        >
          {UI_LANGUAGES.map((l) => {
            const on = current === l.code
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={on}
                lang={l.code === 'zh' ? 'zh-CN' : l.code}
                onClick={() => void choose(l.code)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand)] sm:px-5"
              >
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                      on
                        ? 'border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {on && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                  <span className="text-body font-medium text-[var(--text-primary)]">{l.label}</span>
                </span>
                {busy === l.code ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--text-tertiary)]" aria-hidden />
                ) : pref.data?.locale === l.code ? (
                  <StatusPill tone="neutral" size="sm">
                    {t('settings.language.saved')}
                  </StatusPill>
                ) : null}
              </button>
            )
          })}
        </div>
      </SettingsSection>

      <SettingsSection
        title={t('settings.language.server.title')}
        description={t('settings.language.server.description')}
      >
        <StateBoundary
          loading={pref.isPending}
          error={pref.error}
          hasData={!!pref.data}
          onRetry={() => void pref.refetch()}
          compact
          errorState={{ title: t('settings.language.server.loadError') }}
          skeleton={
            <div className="surface-paper p-5">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="mt-3 h-3 w-72" />
            </div>
          }
        >
          {() =>
            pref.data && (
              <div className="surface-paper flex items-start gap-3 p-4 sm:p-5">
                <Mail className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-body text-[var(--text-primary)]">
                    {t('settings.language.server.resolved', { language: langName(pref.data.resolved) })}
                  </p>
                  <p className="mt-1 text-small text-[var(--text-secondary)]">
                    {pref.data.locale
                      ? t('settings.language.server.explicit', { language: langName(pref.data.locale) })
                      : t('settings.language.server.following')}
                  </p>
                  {outOfSync && (
                    <Button variant="secondary" size="sm" className="mt-3" onClick={() => void choose(current)}>
                      {t('settings.language.server.sync', { language: langName(current) })}
                    </Button>
                  )}
                </div>
                {pref.data.locale && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-shrink-0"
                    loading={clear.isPending}
                    onClick={useDefault}
                  >
                    {t('settings.language.server.useDefault')}
                  </Button>
                )}
              </div>
            )
          }
        </StateBoundary>
      </SettingsSection>

      <DisplaySection />
    </div>
  )
}
