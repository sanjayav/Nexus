import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../ui'
import { crossfadeVariants } from '../../ui/motion'
import { useAuth } from '../../lib/session'
import { hasPermission } from '../../lib/rbac'
import { SettingsNav } from './settings/tabs'
import { isSettingsTab, type SettingsTab } from './settings/tabModel'
import { useMfaStatus } from './queries'
import OrganisationSettings from './settings/OrganisationSettings'
import MarketSettings from './settings/MarketSettings'
import FrameworksSettings from './settings/FrameworksSettings'
import NotificationsSettings from './settings/NotificationsSettings'
import AiSettings from './settings/AiSettings'
import SecuritySettings from './settings/SecuritySettings'
import LanguageSettings from './settings/LanguageSettings'

/**
 * Settings — one page, seven tabs (URL-synced via ?tab=). Workspace tabs
 * (Organisation, Market & compliance, Frameworks, AI) are editable by admins
 * (admin.org) and read-only for everyone else; personal tabs (Notifications,
 * Security, Language & display) belong to the signed-in user.
 */
export default function Settings() {
  const { t } = useTranslation()
  const { permissions } = useAuth()
  const canEditOrg = hasPermission(permissions, 'admin.org')
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: SettingsTab = isSettingsTab(raw) ? raw : 'organisation'
  // 2FA off puts a dot on the Security tab (MfaSection keeps the cache current).
  const mfa = useMfaStatus()

  const openTab = useCallback(
    (next: SettingsTab) => {
      setParams((p) => {
        const n = new URLSearchParams(p)
        if (next === 'organisation') n.delete('tab')
        else n.set('tab', next)
        return n
      })
    },
    [setParams],
  )

  return (
    <div>
      <PageHeader title={t('settings.title')} description={t('settings.description')} />

      <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12">
        <SettingsNav value={tab} onChange={openTab} badges={mfa.data === false ? { security: 'warning' } : {}} />

        <motion.div
          key={tab}
          id={`settings-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`settings-tab-${tab}`}
          tabIndex={-1}
          variants={crossfadeVariants}
          initial="initial"
          animate="enter"
          className="min-w-0 max-w-[760px] pb-16 focus:outline-none"
        >
          {tab === 'organisation' && <OrganisationSettings canEdit={canEditOrg} onOpenTab={openTab} />}
          {tab === 'market' && <MarketSettings canEdit={canEditOrg} />}
          {tab === 'frameworks' && <FrameworksSettings />}
          {tab === 'notifications' && <NotificationsSettings canEditOrg={canEditOrg} />}
          {tab === 'ai' && <AiSettings canEdit={canEditOrg} />}
          {tab === 'security' && <SecuritySettings mfaEnabled={mfa.data ?? null} />}
          {tab === 'language' && <LanguageSettings />}
        </motion.div>
      </div>
    </div>
  )
}
