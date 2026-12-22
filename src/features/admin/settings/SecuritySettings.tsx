import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import MfaSection, { MfaPill } from '../../../components/MfaSection'
import SignOutEverywhere from '../../../components/settings/SignOutEverywhere'
import { useFmt } from '../../../lib/fmt'
import { isPublicDemo, useAuth } from '../../../lib/session'
import { errorMessage } from '../../../lib/http/client'
import { Button, notify } from '../../../ui'
import { SettingsSection } from '../../../components/settings/primitives'
import { useDataExport, useSetMfaStatus } from '../queries'

const EXPORT_KEY = 'aeiforo_last_export_at'

function readLastExport(): string | null {
  try {
    return localStorage.getItem(EXPORT_KEY)
  } catch {
    return null
  }
}

/**
 * Two-step sign-in, signing out of every device, and the personal data export
 * (GDPR Art. 20 / PIPL Art. 45). In the shared public demo "sign out
 * everywhere" is hidden: the server refuses it (it would sign every visitor
 * of that persona out).
 */
export default function SecuritySettings({ mfaEnabled }: { mfaEnabled: boolean | null }) {
  const { t } = useTranslation()
  const f = useFmt()
  const { user } = useAuth()
  const setMfaStatus = useSetMfaStatus()
  const exportData = useDataExport()
  const [exportedAt, setExportedAt] = useState<string | null>(readLastExport)

  const download = () =>
    exportData.mutate(undefined, {
      onSuccess: () => {
        const now = new Date().toISOString()
        try {
          localStorage.setItem(EXPORT_KEY, now)
        } catch {
          /* private mode: the date simply isn't remembered */
        }
        setExportedAt(now)
        notify.success(t('settings.export.done'))
      },
      onError: (e) => notify.error(t('settings.export.failed'), { description: errorMessage(e) }),
    })

  return (
    <div>
      <SettingsSection
        id="two-factor"
        title={t('settings.security.mfaTitle')}
        description={t('components.mfa.intro')}
        aside={<MfaPill enabled={mfaEnabled} />}
      >
        <MfaSection headless onStatusChange={setMfaStatus} />
      </SettingsSection>

      {!isPublicDemo(user) && (
        <SettingsSection id="sessions" title={t('auth.sessions.title')}>
          <SignOutEverywhere />
        </SettingsSection>
      )}

      <SettingsSection title={t('settings.export.heading')} description={t('settings.export.body')}>
        <div className="surface-paper flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <p className="text-small text-[var(--text-secondary)]">
            {exportedAt ? t('settings.export.lastExport', { date: f.dateTime(exportedAt) }) : t('settings.export.none')}
          </p>
          <Button
            variant="secondary"
            icon={<Download className="h-4 w-4" />}
            loading={exportData.isPending}
            onClick={download}
          >
            {exportData.isPending ? t('settings.export.building') : t('settings.export.download')}
          </Button>
        </div>
      </SettingsSection>
    </div>
  )
}
