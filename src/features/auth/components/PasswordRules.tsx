import { useTranslation } from 'react-i18next'
import { Check, Circle } from 'lucide-react'
import { PASSWORD_RULES } from '../../../../shared/signup'
import { passwordChecks } from '../passwordPolicy'

/**
 * Live hints under a new-password field. The length minimum is always shown
 * and ticks green once met; the maximum appears only when exceeded.
 */
export default function PasswordRules({ id, password }: { id: string; password: string }) {
  const { t } = useTranslation()
  const checks = passwordChecks(password).filter((c) => c.id === 'min' || !c.ok)
  return (
    <ul id={id} className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-caption">
      {checks.map((c) => (
        <li
          key={c.id}
          data-ok={c.ok}
          className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${c.ok ? 'text-[var(--status-success)]' : c.id === 'max' ? 'text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
        >
          {c.ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3 w-3" aria-hidden />}
          <span>{t(`auth.password.rules.${c.id}`, { min: PASSWORD_RULES.min, max: PASSWORD_RULES.max })}</span>
          <span className="sr-only">{c.ok ? t('auth.password.met') : t('auth.password.notMet')}</span>
        </li>
      ))}
    </ul>
  )
}
