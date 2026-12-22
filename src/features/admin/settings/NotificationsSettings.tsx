import { useTranslation } from 'react-i18next'
import { SettingsSection } from '../../../components/settings/primitives'
import NotificationPrefs from './NotificationPrefs'
import NotifyChannels from './NotifyChannels'

/** Personal email preferences, then the organisation's team-chat channels. */
export default function NotificationsSettings({ canEditOrg }: { canEditOrg: boolean }) {
  const { t } = useTranslation()
  return (
    <div>
      <SettingsSection title={t('settings.notifications.heading')} description={t('settings.notifications.intro')}>
        <NotificationPrefs />
      </SettingsSection>
      <SettingsSection title={t('settings.channels.title')} description={t('settings.channels.description')}>
        <NotifyChannels canEdit={canEditOrg} />
      </SettingsSection>
    </div>
  )
}
