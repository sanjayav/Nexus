import { useTranslation } from 'react-i18next'
import { hasPermission } from '../../lib/rbac'
import { useAuth } from '../../lib/session'
import { ButtonLink } from '../../ui'
import type { AiGateReason } from './availability'

/** Where each refusal can be resolved, and who may follow the link. */
const ACTION: Record<AiGateReason, { to: string; permission?: string } | null> = {
  ai_disabled: { to: '/settings?tab=ai', permission: 'admin.org' },
  ai_not_configured: null,
  demo_read_only: { to: '/signup' },
  trial_expired: { to: '/settings/workspace-access' },
}

/**
 * AiGate — the state shown where an AI feature would be when the server will
 * not run it: switched off for the organisation, not configured on the
 * deployment, the read-only public demo, or an expired trial. It says why,
 * what still works, and offers the one place where it can be changed.
 *
 *   `panel`   fills the assistant column or a document canvas.
 *   `inline`  one quiet block inside a form or a side panel.
 */
export default function AiGate({
  reason,
  variant = 'panel',
  className = '',
}: {
  reason: AiGateReason
  variant?: 'panel' | 'inline'
  className?: string
}) {
  const { t } = useTranslation()
  const { permissions } = useAuth()
  const action = ACTION[reason]
  const allowed = action && (!action.permission || hasPermission(permissions, action.permission))
  // Only an administrator can switch AI on: everyone else is told whom to ask.
  const body =
    reason === 'ai_disabled' && !allowed
      ? t('assistant.gate.ai_disabled.bodyMember')
      : t(`assistant.gate.${reason}.body`)
  const panel = variant === 'panel'
  return (
    <div
      role="status"
      data-testid="ai-gate"
      data-reason={reason}
      className={
        panel
          ? `flex flex-1 flex-col justify-center px-5 py-10 ${className}`
          : `border-l-2 border-[var(--border-strong)] py-0.5 pl-3 ${className}`
      }
    >
      <h3
        className={
          panel
            ? 'type-h3 text-balance text-[var(--text-primary)]'
            : 'text-small font-medium text-[var(--text-primary)]'
        }
      >
        {t(`assistant.gate.${reason}.title`)}
      </h3>
      <p
        className={
          panel
            ? 'mt-2 max-w-[44ch] text-pretty text-small text-[var(--text-secondary)]'
            : 'mt-0.5 text-caption text-[var(--text-secondary)]'
        }
      >
        {body}
      </p>
      {panel && (
        <p className="mt-2 max-w-[44ch] text-caption text-[var(--text-tertiary)]">{t('assistant.gate.unaffected')}</p>
      )}
      {action && allowed && (
        <div className={panel ? 'mt-5' : 'mt-2'}>
          <ButtonLink to={action.to} size={panel ? 'md' : 'sm'}>
            {t(`assistant.gate.${reason}.action`)}
          </ButtonLink>
        </div>
      )}
    </div>
  )
}
