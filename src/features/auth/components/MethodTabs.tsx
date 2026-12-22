import { useTranslation } from 'react-i18next'
import { Mail, Smartphone } from 'lucide-react'
import { Tabs } from '../../../ui'
import { methodPanelId, type SignInMethod } from '../signInMethod'

/**
 * E-mail or mobile + SMS code (offered up front in Chinese, on request
 * otherwise): a full-width tab list — each tab switches the form below.
 */
export default function MethodTabs({ value, onChange }: { value: SignInMethod; onChange: (m: SignInMethod) => void }) {
  const { t } = useTranslation()
  return (
    <Tabs
      fullWidth
      size="md"
      aria-label={t('auth.cn.methodAria')}
      activeTab={value}
      onChange={(id) => onChange(id === 'phone' ? 'phone' : 'email')}
      tabs={[
        { id: 'email', label: t('auth.cn.tabs.email'), icon: <Mail />, controls: methodPanelId('email') },
        { id: 'phone', label: t('auth.cn.tabs.phone'), icon: <Smartphone />, controls: methodPanelId('phone') },
      ]}
    />
  )
}
