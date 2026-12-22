import { useTranslation } from 'react-i18next'
import { useMutation } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { Button, notify, useConfirm } from '../../ui'
import { auth } from '../../lib/api/auth'
import { errorMessage } from '../../lib/http/client'
import { endSession } from '../../lib/session'

/**
 * "Sign out of all devices" for the account-security settings: after a
 * confirmation, revokes every session server-side (DELETE /api/auth/sessions,
 * which bumps the user's token version), then ends the local session; the
 * session layer opens sign-in with the explanation (`/login?signedOut=all`).
 */
export default function SignOutEverywhere() {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const revoke = useMutation({ mutationFn: auth.revokeAllSessions })

  async function run() {
    const ok = await confirm({
      title: t('auth.sessions.confirmTitle'),
      description: t('auth.sessions.confirmBody'),
      confirmLabel: t('auth.sessions.action'),
      tone: 'destructive',
    })
    if (!ok) return
    revoke.mutate(undefined, {
      onSuccess: () => endSession('signed_out_everywhere'),
      onError: (e) => notify.error(t('auth.sessions.failed'), { description: errorMessage(e) }),
    })
  }

  return (
    <div
      className="surface-paper flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
      data-testid="sign-out-everywhere"
    >
      <p className="max-w-[60ch] text-small text-[var(--text-secondary)]">{t('auth.sessions.body')}</p>
      <Button
        variant="secondary"
        icon={<LogOut className="h-4 w-4" aria-hidden />}
        loading={revoke.isPending}
        onClick={() => void run()}
        data-testid="sign-out-everywhere-submit"
      >
        {t('auth.sessions.action')}
      </Button>
    </div>
  )
}
