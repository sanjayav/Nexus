import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UserPreferences } from '../../../lib/api/users'
import { notify, SegmentedControl, Skeleton, StateBoundary } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import { SettingRow, SettingsCard, Switch } from '../../../components/settings/primitives'
import { useEmailPrefs, useUpdateEmailPrefs } from '../queries'
import SaveStatus from '../../../components/shared/SaveStatus'

type EmailToggle = 'email_on_assignment' | 'email_on_review_request' | 'email_on_anomaly'

const TOGGLES: { key: EmailToggle; i18n: string }[] = [
  { key: 'email_on_assignment', i18n: 'assignment' },
  { key: 'email_on_review_request', i18n: 'review' },
  { key: 'email_on_anomaly', i18n: 'anomaly' },
]
const DIGESTS = ['none', 'daily', 'weekly'] as const

/** Personal email preferences. Each change saves at once and rolls back if the server refuses. */
export default function NotificationPrefs() {
  const { t } = useTranslation()
  const prefs = useEmailPrefs()
  const update = useUpdateEmailPrefs()
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const save = (patch: Partial<Omit<UserPreferences, 'updated_at'>>) =>
    update.mutate(patch, {
      onSuccess: () => setSavedAt(Date.now()),
      onError: (e) => notify.error(t('settings.notifications.saveFailed'), { description: errorMessage(e) }),
    })

  return (
    <StateBoundary
      loading={prefs.isPending}
      error={prefs.error}
      hasData={!!prefs.data}
      onRetry={() => void prefs.refetch()}
      compact
      errorState={{ title: t('settings.notifications.loadFailed') }}
      skeleton={
        <div className="surface-paper space-y-4 p-5">
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-4 w-60" />
        </div>
      }
    >
      {() =>
        prefs.data && (
          <>
            <SettingsCard>
              {TOGGLES.map(({ key, i18n }) => (
                <SettingRow
                  key={key}
                  label={t(`settings.notifications.${i18n}.label`)}
                  hint={t(`settings.notifications.${i18n}.description`)}
                  htmlFor={`pref-${key}`}
                  control={<Switch id={`pref-${key}`} checked={prefs.data[key]} onChange={(v) => save({ [key]: v })} />}
                />
              ))}
              <SettingRow
                label={t('settings.notifications.digest')}
                hint={t('settings.notifications.digestHint')}
                control={
                  <SegmentedControl
                    aria-label={t('settings.notifications.digestAria')}
                    value={prefs.data.digest_frequency}
                    onChange={(v) => save({ digest_frequency: v })}
                    options={DIGESTS.map((v) => ({ value: v, label: t(`settings.notifications.digestOptions.${v}`) }))}
                  />
                }
              />
            </SettingsCard>
            <div className="mt-2">
              <SaveStatus state={update.isPending ? 'saving' : savedAt ? 'saved' : 'idle'} savedAt={savedAt} />
            </div>
          </>
        )
      }
    </StateBoundary>
  )
}
