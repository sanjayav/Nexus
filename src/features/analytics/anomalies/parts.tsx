import { useTranslation } from 'react-i18next'
import { StatusPill } from '../../../ui'
import { SEVERITY_TONE, sevKey } from './model'

/** One severity scale for the triage list, the feed and the AI panel. */
export function SeverityPill({ severity, size = 'md' }: { severity: string; size?: 'sm' | 'md' }) {
  const { t } = useTranslation()
  const key = sevKey(severity)
  return (
    <StatusPill tone={SEVERITY_TONE[key]} dot={key === 'critical'} size={size}>
      {t(`anomalyPage.severity.${key === 'warning' ? 'warn' : key}`)}
    </StatusPill>
  )
}
